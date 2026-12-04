<!-- insrc:artifact LLD-e2b0c8b9b30b6a93-s10 -->

# LLD: STORY-e2b0c8b9b30b6a93-s10 — Review a fixed copy of a stated scope

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**HLD base run:** `wf-1796377855989-yy439x`
**HLD effective hash:** `e32310a47b37...`
**Tracker:** [insors-ai/insrc#514](https://github.com/insors-ai/insrc/issues/514)

This Story makes a security review run on a private copy of a stated scope: the latest commit's bytes plus the files the request names, as they are when the review starts, written into an owner-only folder outside the repository without running any repository filter and without any write going through a link. The code rounds and the report work on that copy and state the commit, the named files and everything left out; the code round's session is denied the live checkout and its analyze answers have their paths translated into the copy. The copy is never indexed and is removed when the review ends. Until the audit runner replaces it, the previous dependency collector still reads the live checkout, and the report says so.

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

**Rollout phase:** Phase E — the review snapshot
**Owns:** `sc13` (Review snapshot)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The description schema and its checker, the registry's storage and refusal messages, the shipped list of units, the schema-version rule, the default tooling provider that refuses everything, the semver, Go module and custom orderings, the contents and versioning of the marker catalogue, and the draft Gradle and Go units used in tests. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: How the walk visits a root, how the .gitignore and committed-file rules and the link rules are applied and recorded, how claims are attributed and source files left out of the unclaimed list, how a hook is guarded, abandoned and cancelled, and whether the indexer's existing file filter can be reused for the ignore rule without its extra sources and exclusions. — owns `sc5`
- `s3`: The rules that put each entry under exactly one heading, heading wording, the per-host tally, the naming of skipped content, the all-audited line, the rendered text and its escaping. — owns `sc6`
- `s4`: Which causes stop and which are limits, the wording of what is missing, how the required-coverage setting is stored, validated and read, and the Review settings group with its rows in the terminal interface, the VS Code panel and the JetBrains section. — owns `sc7`
- `s5`: The advisory service and batching, the provenance-to-outcome rules including private name patterns and how an undeclared registry is explained, how the mirror and pattern settings are stored and read, matching a version against a range with the unit's comparer, retry, timeout and cancellation. — owns `sc8`
- `s6`: The permission setting and its default, the private copy and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms, cancellation and the guidance for enabling permission. — owns `sc9`
- `s7`: How the build gate, the package tool and the analyzer are switched to the contents query for described languages while keeping their present paths for npm, pip-family and cargo, and the tests that pin those paths. — owns `sc10`
- `s9`: The order of the audit; how each advisory outcome and each left-out path becomes a ledger entry; changing the review rounds and report to take a complete audit where they take the previous collector's evidence; the stopped response and its record; cancellation through the step; and removing the handler's call to the previous collector, with no flag. The previous collector stays in the repository unused by the review. — owns `sc11`
- `s8`: The case list and fixture layout with its required cases, how a missing tool or service makes a case skipped, the rule that completeness needs every case passed, the stand-in advisory transport, and the report language epics attach to their approvals. — owns `sc12`

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `SnapshotBuilderFactory.create`

```typescript
create(parts: { readonly temporaryParent: string }): SnapshotBuilder
```

**Parameters:**
- `parts: { readonly temporaryParent: string }` — The folder copies are made under; the review step gives the daemon's temporary folder.

**Returns:** `SnapshotBuilder` — A builder holding only the parent folder.

**Postconditions:**
- Exported as snapshotBuilderFactory from the new review-snapshot module.

### 3.2 `SnapshotBuilder.create`

```typescript
create(request: SnapshotRequest, signal?: AbortSignal): Promise<ReviewSnapshot>
```

**Parameters:**
- `request: SnapshotRequest` — The repository's folder and the files the request names.
- `signal: AbortSignal` _(optional)_ — Cancels the build.

**Returns:** `Promise<ReviewSnapshot>` — The finished copy with its commit, named files, left-out list and identity.

**Errors:**
- `SnapshotRefusedError` when The folder is not in a git working tree or has no commit; its spelled or resolved path holds '?', '{', '}' or a backslash; the temporary parent lies inside the repository; a named path leaves the repository, is a directory, lies in git data, is reached through a link in the working tree, is neither a regular file nor a link, or is neither committed nor present; a named file keeps changing while it is read; or the commit holds an unsafe entry or submodule name.
- `SnapshotFailedError` when git or the file system fails while the copy is written.
- `the signal's abort reason` when The build is cancelled.

**Preconditions:**
- repoPath is a folder in a git working tree. No registration is asked or checked; the security review step keeps its own admission check before it calls.

**Postconditions:**
- The copy is a new owner-only folder under temporaryParent, outside the repository by both spelled and resolved path; nothing is written into the repository or its git data.
- The commit is resolved once. Every object is read raw with the isolated git environment: no checkout, filter, export rule, hook, replacement object or lazy fetch runs. When repoPath lies below the top of its working tree, the copy holds the commit's content under repoPath and every path is relative to it.
- The commit's regular files are written first, then the named files, then the links, the commit's and the named ones. Every write makes a new entry without following a link, so nothing is ever written through one.
- Files keep their executable bit; links are written as links; an absolute link target inside the repository is written as the same place inside the copy, and every other target as committed.
- An entry with a '.', '..' or '.git' segment in any letter case, or lying beneath a link entry, refuses the build.
- A submodule is written from a store on this machine, recursively. Its name, taken from the committed .gitmodules, must satisfy git's own rule for submodule names, or the build is refused. Its store is the .git folder at its own place in the working tree when it keeps one there, a real folder and not a link, and otherwise modules/<name> under the repository's git folder, that of the working tree first and then the common one; a nested submodule's store is found the same way under its parent's store. A .git file at its place is followed only when it points to one of those modules places, and a modules place that resolves outside its modules folder is not a store.
- A large-file pointer is replaced by its locally stored content after its hash is checked. What is missing, including a submodule whose store is absent or lies anywhere else, objects a partial clone never fetched and names that collide on this file system, is not written and is listed as content-unavailable with how to fetch it; for a submodule that is the command that fetches it, or git submodule absorbgitdirs for one stored elsewhere.
- A named path is looked at without following links, folder by folder: a link above it in the working tree refuses it, and only a regular file or a link is read. A regular file replaces or adds that path with its bytes as read, whether committed, uncommitted or ignored; a named link must resolve inside the repository and is written as a link; a named committed file that is gone is removed from the copy and listed with a null digest.
- Where the commit holds a link at a folder above a named path, that link is not written and a real folder is made. Where a named path needs a folder at a place the commit holds a file, or is a file at a place the commit holds a folder, the named file wins. Each committed entry displaced this way is listed as uncommitted-change.
- Left out as uncommitted-change, one entry per path not named: staged differences from the commit, tracked files whose bytes differ from the staged version after allowing for line-ending conversion and large-file pointers, deletions, and untracked files that no .gitignore file ignores. An untracked folder holding its own .git is one entry, the folder with a trailing '/', and is not read. The builder compares bytes itself and runs no git command that converts working-tree content.
- A working-tree path that is neither a regular file, a folder nor a link, such as a pipe or a socket, is never opened: it is listed as uncommitted-change saying it is not a regular file.
- Left out as ignored-directory or ignored-link: untracked directories and links that the repository's .gitignore files ignore, judged without per-machine exclude files; ignored plain files are not listed.
- identity is a digest over the commit and, in path order, each named path with its digest or the mark that it is gone; it does not depend on the order of the request.
- A cancelled or failed build removes what it made.
- The copy's folder carries the builder's own name prefix 'review-snapshot-' and an owner record. Before building, only folders with that prefix whose recorded process no longer runs are removed, one without a readable record only after a day; folders with any other name are never touched.

### 3.3 `ReviewSnapshot.toSnapshotPath`

```typescript
toSnapshotPath(repositoryPath: string): string | undefined
```

**Parameters:**
- `repositoryPath: string` — An absolute path under the repository, in its spelled or resolved form.

**Returns:** `string | undefined` — The same place in the copy, or undefined when the copy does not hold it or the path is outside the repository.

**Postconditions:**
- A neighbouring folder whose name merely starts with the repository's is not inside it.

### 3.4 `ReviewSnapshot.toRepositoryPath`

```typescript
toRepositoryPath(snapshotPath: string): string | undefined
```

**Parameters:**
- `snapshotPath: string` — An absolute path under the copy's root.

**Returns:** `string | undefined` — The same place in the repository, or undefined for a path outside the copy.

### 3.5 `ReviewSnapshot.remove`

```typescript
remove(): Promise<void>
```

**Returns:** `Promise<void>` — Resolves when the copy's folder is gone.

**Errors:**
- `SnapshotFailedError` when The folder cannot be removed.

**Postconditions:**
- Removes only the folder this snapshot made, follows no link, and a second call does nothing.

### 3.6 `handleSecurityReviewStep`

```typescript
handleSecurityReviewStep(request: SecurityReviewStepRequest, signal?: AbortSignal): Promise<SecurityReviewStepResponse>
```

**Parameters:**
- `request: SecurityReviewStepRequest` — The fresh or resumed request, unchanged in shape.
- `signal: AbortSignal` _(optional)_ — Cancellation, as today, and passed to the copy.

**Returns:** `Promise<SecurityReviewStepResponse>` — confirm_wait or done, as today; the report states its scope.

**Errors:**
- `SecurityReviewTargetUnreachableError` when A named file is neither in the working tree nor in the latest commit, or cannot be read.
- `SnapshotRefusedError` when The copy cannot be made as asked.

**Postconditions:**
- It refuses an unregistered repository before anything else, as today, and only then calls the builder.
- The freshness pause for the named files is as today; a named file that is committed and gone is not freshness-checked instead of being refused.
- The copy is made after any wait has ended and after the model is resolved, so it holds the named files as they are at the start of the review.
- The settings the review itself reads, the model setting among them, are read for the registered repository.
- The copy is removed in every ending after it was made: done, failure or cancellation. A removal failure is logged and does not replace the review's own outcome.
- The previous dependency collector still reads the registered repository until the audit runner replaces it. It is given only the named files that exist there when it is called, since it reads every target it is given and fails on one that is gone; when none of them exists it is given an empty list.

### 3.7 `runSecurityReview`

```typescript
runSecurityReview(repoPath: string, targets: ReviewTargets, opts: { readonly reviewId: string; readonly modelSelection: SecurityModelSelection; readonly advisoryEvidence: SecurityAdvisoryEvidence; readonly snapshot: ReviewSnapshot; readonly now: string; readonly epicHash?: string; readonly storyId?: string; readonly degraded?: boolean }): Promise<SecurityReviewReport>
```

**Parameters:**
- `repoPath: string` — The registered repository, where receipts, checkpoints and the record are written.
- `targets: ReviewTargets` — The named files, repository-relative, those that are gone included.
- `opts: { reviewId, modelSelection, advisoryEvidence, snapshot: ReviewSnapshot, now, epicHash?, storyId?, degraded? }` — As today, plus the copy the rounds run on.

**Returns:** `Promise<SecurityReviewReport>` — The report with the review's scope, confirmed findings, findings out of scope and findings that name no file.

**Errors:**
- `ContentIdentityMismatchError` when The previous collector reports that its own collection saw the content move.
- `SecurityModelUnavailableError` when As today.

**Preconditions:**
- snapshot.repoPath is repoPath.

**Postconditions:**
- Both rounds run on the copy. The live content identity is no longer recomputed before or between rounds or before persisting.
- A receipt identity not given by the caller is derived from the copy's identity.
- Each round's findings are checked against the copy before reconciliation: a finding with a file location the copy holds, at a line the file has, is kept; one whose file locations all fail is listed in outOfScopeFindings and is not among the findings; one with no file location is kept and its id listed in unconfirmedFindingIds. File locations are reported repository-relative.
- The report's scope holds the commit, the named files, the whole left-out list and the identity. Its markdown states the commit, the named files with those that are gone, the left-out list capped at 200 entries with the full count, and that the dependency section was read from the live checkout.
- The only writes into the registered repository are the review's own records, as today.

### 3.8 `buildSecurityRoundHooks`

```typescript
buildSecurityRoundHooks(snapshot: ReviewSnapshot, targets: ReviewTargets, modelSelection: SecurityModelSelection & { readonly status: 'configured' }, reviewId: string): RoundDriverHooks<SecurityFinding>
```

**Parameters:**
- `snapshot: ReviewSnapshot` — The copy the code pass reads; replaces the repository path.
- `targets: ReviewTargets` — The named files.
- `modelSelection: SecurityModelSelection & { readonly status: 'configured' }` — As today.
- `reviewId: string` — As today.

**Returns:** `RoundDriverHooks<SecurityFinding>` — As today.

**Postconditions:**
- Nothing of the live checkout's path is given to the code pass prompt.

### 3.9 `runSecurityCodePass`

```typescript
runSecurityCodePass(snapshot: ReviewSnapshot, targets: ReviewTargets, modelSelection: SecurityModelSelection & { readonly status: 'configured' }, round: number, reviewId?: string): Promise<readonly SecurityFinding[]>
```

**Parameters:**
- `snapshot: ReviewSnapshot` — The copy; the session starts in its root.
- `targets: ReviewTargets` — The named files; those that are gone are listed as deleted.
- `modelSelection: SecurityModelSelection & { readonly status: 'configured' }` — As today.
- `round: number` — As today.
- `reviewId: string` _(optional)_ — As today.

**Returns:** `Promise<readonly SecurityFinding[]>` — As today, before confirmation.

**Errors:**
- `UnqualifiedCapabilityPolicyError` when As today.

**Postconditions:**
- The session runs with the strict policy and the repository view of the copy.
- The prompt says that the files are a copy, that graph answers may reflect later edits, that every finding must be confirmed by reading the copy, and that files marked out of scope are not to be reported.

### 3.10 `CliProvider.runReadOnlySession`

```typescript
runReadOnlySession<T>(prompt: string, schema: StructuredSchema, opts: ReadOnlySessionOpts & { readonly repositoryView?: { readonly repoPath: string; readonly root: string } }): Promise<T>
```

**Parameters:**
- `prompt: string` — As today.
- `schema: StructuredSchema` — As today.
- `opts: ReadOnlySessionOpts` — As today, plus the optional repository view.

**Returns:** `Promise<T>` — As today.

**Errors:**
- `RepositoryViewUnsupportedError` when A view is given to a provider or policy that cannot enforce it, anything but claude with the strict policy and the local provider included, or a path of the view holds '?', '{', '}' or a backslash.

**Postconditions:**
- Without a view, behaviour is exactly today's.
- With a view, claude is also given one deny rule for the registered repository's spelled path and one for its resolved path when that differs, each passed as its own argument and written Read(//<absolute path>/**) so that it begins with two slashes, as Read(//home/u/repo/**) for /home/u/repo, with ( ) [ ] and * in the path escaped by a backslash.
- With a view, the session's insrc server is told the view and the registered repository.

### 3.11 `forwardStep`

```typescript
forwardStep(tool: StepToolName, rawArgs: unknown, extra?: ForwardStepExtra, deps?: ForwardStepDeps): Promise<StepMcpEnvelope>
```

**Parameters:**
- `tool: StepToolName` — The step tool.
- `rawArgs: unknown` — The client's arguments, validated by the daemon; for a session with a view, already translated.
- `extra: ForwardStepExtra` _(optional)_ — As today.
- `deps: ForwardStepDeps` _(optional)_ — As today; the view's registered repository is given as cwd and envRepo.

**Returns:** `Promise<StepMcpEnvelope>` — As today; for a session with a view, translated.

**Postconditions:**
- An insrc server started with a repository view turns copy paths in the arguments of an analyze call into repository paths, leaving the state token untouched, before its refusal of unconverted repositories reads them, and gives that refusal the registered repository as the fallback, so the check judges the registered repository and never the copy.
- It forwards the call as the registered repository and turns every repository path in the reply and its progress frames into the copy's path, marking one the copy does not hold as out of scope.
- A view that cannot be read refuses every analyze call; none is forwarded untranslated.
- Without a view nothing changes.

## 4. Data model changes

### 4.1 `SnapshotRequest, LeftOutKind, LeftOutPath, NamedFile, ReviewSnapshot, SnapshotBuilder, SnapshotBuilderFactory` — new

The sc13 types exactly as sketched, in a new review-snapshot module.

**Call sites:**
- `src/workflow/security-review/handle-security-review-step.ts:342-406`
- `src/workflow/security-review/run-security-review.ts:205-292`

### 4.2 `snapshot folder` — new

One folder per review under the daemon's temporary folder, named with the prefix 'review-snapshot-', holding the copy's root beside a small owner record naming the process that made it and the repository, used to remove abandoned copies of this kind only.

**Call sites:**
- `src/workflow/security-review/audit-workspace.ts:401-434`
- `src/shared/paths.ts:51`
- `src/daemon/tools/git-isolation.ts:11-28`

### 4.3 `repository view, path translation and the order of checks in the session's insrc server` — new

The pair of registered repository and copy root, with one shared translation used by the snapshot and by the insrc server of a review session. In that server the translation comes first in the forwarding path, ahead of the unconverted-repository refusal, which keeps its rules and now sees repository paths.

**Call sites:**
- `src/mcp/server.ts:218-262`
- `src/mcp/server.ts:255-275`
- `src/daemon/repo-schema-guard.ts:25-49`
- `src/mcp/forward-step.ts:116-150`

### 4.4 `ReadOnlySessionOpts` — field-add

An optional repository view on the declared options. Existing callers give none and keep today's session arguments. The local provider refuses a view.

**Call sites:**
- `src/shared/types.ts:243-266`
- `src/agent/providers/ollama.ts:785`
- `src/agent/providers/cli-provider.ts:143-189`
- `src/agent/providers/cli-provider.ts:856-875`
- `src/agent/providers/capability-qualification.ts:18-38`

### 4.5 `SecurityReviewReport` — field-add

Three fields are added: scope: { readonly commit: string; readonly named: readonly NamedFile[]; readonly leftOut: readonly LeftOutPath[]; readonly identity: string }, outOfScopeFindings: readonly SecurityFinding[] and unconfirmedFindingIds: readonly string[]. The report object's scope holds the whole left-out list; only the markdown caps it at 200 entries and states the full count.

**Call sites:**
- `src/workflow/security-review/run-security-review.ts:56-73`

### 4.6 `what a review is pinned to` — invariant-change

Today the rounds read the live checkout and the review refuses when its content identity moves. They now read the copy, so nothing needs re-verifying and the receipt identity comes from the copy. The previous collector's own instability refusal is kept while it is still used.

**Call sites:**
- `src/workflow/security-review/run-security-review.ts:84-101`
- `src/workflow/security-review/run-security-review.ts:205-292`
- `src/workflow/security-review/content-identity.ts:100-156`

### 4.7 `named files that are gone` — invariant-change

Today a missing target is refused as unreachable. A target that the latest commit holds is now a deletion in scope; one neither present nor committed is still refused. The previous collector, which reads every target it is given, is given only those that exist.

**Call sites:**
- `src/workflow/security-review/handle-security-review-step.ts:160-188`
- `src/workflow/security-review/handle-security-review-step.ts:313-340`
- `src/workflow/security-review/collect-dependency-advisories.ts:655-668`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc13` | implements | Implements the builder, its factory and the snapshot with path translation and removal, and moves the security review's rounds, report and analyze session onto it. The builder asks no registration, so a caller such as the acceptance suite can give it a temporary repository. |

## 7. Error paths

**Error cases**

- **The folder is not in a git working tree, or its repository has no commit yet.** (recoverable)
  - Detection: Asking git for the working tree and resolving HEAD to a commit fail.
  - Response: SnapshotRefusedError saying a review needs a git repository with at least one commit; nothing is left on disk.
  - User impact: The user commits first.
- **The repository's path holds a character the read-blocking rule cannot be relied on for.** (recoverable)
  - Detection: The spelled and resolved paths are checked for '?', '{', '}' and backslash before anything is made, and again by the provider before a session starts.
  - Response: SnapshotRefusedError naming the character; the provider answers RepositoryViewUnsupportedError.
  - User impact: Such a repository cannot be reviewed under that path; nothing runs that could read the live checkout.
- **The temporary folder lies inside the repository, or the repository contains the daemon's home.** (terminal)
  - Detection: Both folders are compared by spelled and resolved path before anything is made.
  - Response: SnapshotRefusedError naming both folders.
  - User impact: Such a repository cannot be reviewed from that place.
- **git fails or the disk fills while objects are written.** (recoverable)
  - Detection: A git process exits non-zero or ends early, or a write raises.
  - Response: SnapshotFailedError with the step and the cause; the partial folder is removed.
  - User impact: The review does not run; the user frees space or repairs the repository.
- **A tree entry or a submodule name would write or read outside its place.** (terminal)
  - Detection: Each entry's segments and its parent entries are checked before writing, and each submodule name is checked against git's rule before any store is looked for.
  - Response: SnapshotRefusedError naming the entry or the name.
  - User impact: A crafted commit cannot be reviewed, and cannot write or read outside the copy and the repository's own stores.
- **A named file is being written while it is read.** (recoverable)
  - Detection: Its size or modification time differs after the read from before it.
  - Response: Read again, up to three times, then SnapshotRefusedError naming the file.
  - User impact: The user retries once the writer is done.
- **A named path is a directory, leaves the repository, lies in git data, is reached through a link in the working tree, is neither a regular file nor a link, is a link resolving outside the repository, or is neither present nor committed.** (recoverable)
  - Detection: Lexical checks, a look at each folder above it and at the path itself without following links, and a lookup in the commit.
  - Response: Refused with the path and the reason, by the step's existing target errors where they apply.
  - User impact: The user names the file by its real path or corrects the request.
- **Submodule, large-file or partial-clone content is not on this machine, or a submodule's store lies somewhere other than the places git keeps it.** (recoverable)
  - Detection: The object store does not have the object, neither the submodule's own .git folder nor a modules place under the repository's git folders holds its store, or the stored large file is absent or fails its hash.
  - Response: Not written; listed as content-unavailable with the command that fetches it, or git submodule absorbgitdirs for a store kept elsewhere.
  - User impact: The report names what was not reviewed and how to make it reviewable; no store at an unexpected place is read.
- **Listing the left-out content fails.** (recoverable)
  - Detection: A git listing exits non-zero, or a tracked file cannot be read for comparison.
  - Response: A failed listing fails the build; a single unreadable file is listed as uncommitted-change saying it could not be compared.
  - User impact: A review never claims a scope it could not work out.
- **The code pass is asked for with a provider that cannot enforce the view.** (recoverable)
  - Detection: The provider kind and policy are checked before any process starts.
  - Response: RepositoryViewUnsupportedError; no session starts and no unprotected session is tried instead.
  - User impact: The user configures a claude security model.
- **The session's insrc server gets a view it cannot read.** (recoverable)
  - Detection: The view is parsed and its two folders checked when the server starts.
  - Response: Every analyze call returns an error envelope; nothing is forwarded.
  - User impact: The round works from file reads alone.
- **An analyze call fails, is refused for an unconverted repository, or the reply is not the expected shape.** (recoverable)
  - Detection: The server's refusal, the daemon's error envelope, or text that does not parse.
  - Response: The error text and any unparsed text are translated the same way as a reply; the refusal speaks of the registered repository, which it judged.
  - User impact: An error message never hands the round a live path.
- **The review fails or is cancelled after the copy was made.** (recoverable)
  - Detection: The step's cleanup runs whenever control leaves the review.
  - Response: The copy is removed and the original error or cancellation is what the caller gets.
  - User impact: No copy is left behind.
- **The copy cannot be removed, or the daemon stops mid-review.** (recoverable)
  - Detection: Removal raises; or a later build finds a folder with the builder's prefix whose owner process no longer runs.
  - Response: Logged with the folder; a later build removes it.
  - User impact: A copy may remain on disk, owner-only, until the next review.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A request naming committed files with no changes at all. | The copy is the commit; the named files are listed with their digests and nothing is left out for changes. |
| A named file that is new and uncommitted, or ignored, or an uncommitted lockfile. | It is in the copy; other uncommitted or ignored content is not. |
| An uncommitted lockfile that is not named. | Not in the copy; listed as uncommitted-change. |
| A named file that has been deleted. | Removed from the copy, listed with a null digest, shown to the code pass as deleted, not freshness-checked and not given to the previous collector, so the review runs. |
| A request whose named files have all been deleted. | The previous collector is given an empty list and the review runs. |
| A folder committed as a link that is now a real folder holding a named file. | The copy gets a real folder with the named file; the committed link is not written and is listed. |
| A named file where the commit holds a folder, or a named path below a place the commit holds a file. | The named file is written; the displaced committed entries are listed. |
| A named path below a folder that is a link in the working tree. | Refused, even when the link leads inside the repository. |
| A tracked file replaced by a pipe, and an untracked socket. | Neither is opened; each is listed as not a regular file. |
| An untracked, unignored folder holding its own .git. | One uncommitted-change entry for the folder with a trailing '/'; its content is not read. |
| A file with staged and then further unstaged edits, not named. | One uncommitted-change entry; the copy holds the committed bytes. |
| A rename that is not committed, with neither name given. | The copy holds the old name; both paths are listed. |
| A committed link pointing outside the repository. | Written as committed, for the walk's link rules to judge; reading through it is subject to the same permissions as today. |
| A committed absolute link pointing into the repository. | Written as pointing at the same place in the copy. |
| Line-ending conversion or large-file tracking in use. | Unchanged files are not listed as changed. |
| A submodule that is initialised, one nested inside it, and one never initialised. | The first two are written from local stores; the third is listed as content-unavailable. |
| A submodule added from a repository already in the working tree, which keeps its own .git folder. | It is written from that store. |
| A submodule initialised in a linked working tree, whose store lies under that tree's own git folder. | It is written from that store. |
| A submodule whose .git file points to a store outside the modules places. | Not read; listed as content-unavailable naming git submodule absorbgitdirs. |
| A repository with export-ignore, filters and hooks configured. | None runs and every committed file is in the copy as stored. |
| A linked worktree registered as the repository, or a repository folder below the top of its working tree. | Its own HEAD and working files are used; for a folder below the top, the copy holds only what lies under it. |
| A temporary git repository that was never registered, given to the builder directly. | The copy is built as for any repository. |
| Two reviews of the same repository at the same time, beside an audit folder and a tooling session folder. | Each review has its own folder and identity; no build removes another running process's folder or a folder of another kind. |
| A repository path with spaces, commas, parentheses, brackets or '*'. | The deny rule is escaped where needed and blocks the checkout; path translation still replaces the repository prefix. |
| More than 200 left-out paths. | The report object lists every one; the markdown shows 200 and states the full count. |
| The session's analyze step call names the copy as its repository while the copy carries no schema marker. | The argument is translated before the check, so a converted registered repository is not refused. |
| A graph answer naming a file added after the copy was made, and one in another registered repository. | The first is shown as out of scope; the second is left as it is, and a finding on either is out of scope. |
| A finding naming a line beyond the end of the copied file. | That location does not confirm; a finding with no other confirming location is listed as out of scope. |
| A finding with no file location. | Kept and marked as not confirmed against the copy. |

**Invariants to preserve**

- An unregistered repository is refused by the review step before any file is touched, on fresh and resumed requests. [[c1]]
- A stale index for a named file still pauses with confirm_wait, and a degraded run is still recorded as degraded. [[c1]]
- Round receipts, checkpoints and the REVIEW record are written in the registered repository, and a failed round still records its failing receipt. [[c2]]
- An unavailable security model is refused with no fallback, and a provider that cannot enforce the strict policy never starts. [[c3]]
- The review session loads user-level settings only and only the insrc server's two analyze tools. [[c3]]
- Read-only sessions of other callers start with exactly today's arguments. [[c3]]
- A step call on an unconverted repository is still refused by the insrc server, and a call carrying only a state token is still not checked against a fallback. [[c4]]
- git is read with the isolated environment, and temporary folders are owner-only and outside the repository. [[c5]]

## 8. Test strategy

**Test framework:** `node:test`

**Test levels**

- **unit** — The copy's contents, left-out list, identity, translation and removal over temporary git repositories.
  - Subjects: `The copy holds the commit's raw bytes, executable bits and links, with export-ignore, filters and hooks configured and none of them run`, `Named files: modified, new, ignored, uncommitted lockfile, deleted, a named link, and a file changing while read`, `No write goes through a link: a committed link above a named path is replaced by a real folder, a named file displaces a committed file or folder, and a marker outside the copy is never written`, `A named path below a working-tree link, a named pipe and a named folder are refused`, `The left-out list: staged, unstaged, deleted, renamed and untracked paths, a pipe and a socket never opened, an untracked nested repository as one entry, ignored folders and links by .gitignore only, line-ending and large-file cases not listed`, `Submodules: present, nested and missing; one keeping its own .git folder and one initialised in a linked working tree written from those stores; one whose .git file points elsewhere listed as unavailable with the absorbgitdirs command; an unsafe submodule name refused`, `Large files present, missing and with a wrong hash; a partial clone; a case collision on a stand-in file system`, `Unsafe entries and entries beneath links are refused and nothing is written outside the copy`, `A temporary repository that was never registered is copied, a folder below the top of a working tree copies only its part, and a path holding '?', '{', '}' or a backslash is refused`, `Identity is stable across request order and changes with the commit or a named file`, `toSnapshotPath and toRepositoryPath, including a neighbouring folder with a longer name and the resolved spelling`, `remove is idempotent and follows no link; abandoned copies of dead processes are removed, a live one, an audit folder, a tooling folder and a recent folder without a record are kept`, `A cancelled and a failed build leave nothing`, `The shared translation: arguments in, replies and error text out, the state token untouched, out-of-scope marking`, `Finding confirmation: held file and line, line beyond the end, not held, no location`, `The report object holds more than 200 left-out paths whole while its markdown shows 200 and the full count`, `The session arguments with and without a view: each deny rule its own argument, beginning with two slashes, characters escaped; the refusal for other providers, the local provider, other policies and unreliable characters`
  - Fixtures: `Temporary git repositories with submodules of each store kind, a linked working tree, large-file pointers and local stores, links, ignore files, attributes, filters, hooks, a pipe and a socket`
- **integration** — The step handler, the review and the session's insrc server on a copy, with a stand-in model and daemon.
  - Subjects: `A review over committed and uncommitted named files reports the commit, the named files and the left-out list, and its code pass runs in the copy`, `A request naming a deleted committed file beside a present one, and one naming only deleted files, complete with the real previous collector over a temporary repository without manifests, which is given only the files that exist`, `Files changed, added and removed in the repository during both rounds leave what the rounds read and the report's scope unchanged, and the review does not refuse for it`, `The insrc server started with a view forwards analyze calls as the registered repository and returns only copy paths; with a broken view it forwards nothing`, `An analyze step call naming a copy that has no schema marker is forwarded for a converted registered repository, and an unconverted registered repository is still refused`, `A stale named file still returns confirm_wait; both answers lead to a copy made afterwards; a deleted committed file does not pause or refuse`, `The review step still refuses an unregistered repository before the builder is called`, `A repository with its own security model setting is reviewed with it`, `After done, a round failure, a cancellation and a collector refusal the copy is gone and the repository's status differs only by the review's records`, `The copy never appears in the repository registry or the index`
  - Fixtures: `A scripted read-only session`, `A stand-in daemon stream answering analyze calls with repository paths`, `A temporary repository registered in the test's own daemon state`
- **contract** — The exports match sc13 and existing callers are unaffected.
  - Subjects: `The exported types match the sc13 sketch`, `The report's scope, outOfScopeFindings and unconfirmedFindingIds have the stated names and types`, `Read-only sessions without a view build today's arguments`, `An insrc server without a view forwards and refuses exactly as today`
- **live** — The real claude session and a large repository.
  - Subjects: `With INSRC_LIVE_TESTS, a real claude read-only session with a view is refused a live file, a link into the repository and a search over it, and reads the copy, for repository paths with spaces, commas, parentheses, brackets and '*'`, `With INSRC_LIVE_TESTS, a real code round's analyze call returns only copy paths`, `The time to copy a repository of 50,000 files is measured against the five minute target and recorded`
  - Fixtures: `An installed claude CLI`, `A generated repository of 50,000 files`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac53` | `The copy holds the commit's raw bytes, executable bits and links, with export-ignore, filters and hooks configured and none of them run`, `Named files: modified, new, ignored, uncommitted lockfile, deleted, a named link, and a file changing while read`, `A review over committed and uncommitted named files reports the commit, the named files and the left-out list, and its code pass runs in the copy`, `A request naming a deleted committed file beside a present one, and one naming only deleted files, complete with the real previous collector over a temporary repository without manifests, which is given only the files that exist`, `Submodules: present, nested and missing; one keeping its own .git folder and one initialised in a linked working tree written from those stores; one whose .git file points elsewhere listed as unavailable with the absorbgitdirs command; an unsafe submodule name refused` |
| `ac54` | `Files changed, added and removed in the repository during both rounds leave what the rounds read and the report's scope unchanged, and the review does not refuse for it`, `With INSRC_LIVE_TESTS, a real claude read-only session with a view is refused a live file, a link into the repository and a search over it, and reads the copy, for repository paths with spaces, commas, parentheses, brackets and '*'` |
| `ac55` | `The left-out list: staged, unstaged, deleted, renamed and untracked paths, a pipe and a socket never opened, an untracked nested repository as one entry, ignored folders and links by .gitignore only, line-ending and large-file cases not listed`, `A review over committed and uncommitted named files reports the commit, the named files and the left-out list, and its code pass runs in the copy`, `The report object holds more than 200 left-out paths whole while its markdown shows 200 and the full count` |
| `ac56` | `The shared translation: arguments in, replies and error text out, the state token untouched, out-of-scope marking`, `Finding confirmation: held file and line, line beyond the end, not held, no location`, `The insrc server started with a view forwards analyze calls as the registered repository and returns only copy paths; with a broken view it forwards nothing`, `An analyze step call naming a copy that has no schema marker is forwarded for a converted registered repository, and an unconverted registered repository is still refused`, `The copy never appears in the repository registry or the index` |
| `ac57` | `A stale named file still returns confirm_wait; both answers lead to a copy made afterwards; a deleted committed file does not pause or refuse` |
| `ac58` | `A repository with its own security model setting is reviewed with it (that its permission, required coverage and advisory settings apply to the copy is proven by the audit Story)` |
| `ac59` | `A cancelled and a failed build leave nothing`, `remove is idempotent and follows no link; abandoned copies of dead processes are removed, a live one, an audit folder, a tooling folder and a recent folder without a record are kept`, `After done, a round failure, a cancellation and a collector refusal the copy is gone and the repository's status differs only by the review's records` |

## 9. Migration

**State before:** A security review reads the live checkout: after pausing on a stale index for the named files, it runs the dependency collector and both code rounds over the repository, pins the targets with a content identity that it recomputes before each round and before persisting, and refuses when that identity moves. The code round's session starts in the repository and its analyze calls answer with repository paths; the session's insrc server refuses a step call on an unconverted repository from its raw arguments. A target that no longer exists is refused, and the collector reads every target it is given.

**State after:** The review makes a private copy of the latest commit plus the named files, runs both rounds on it, states the scope and what was left out, takes receipt identity from the copy and removes it afterwards. The session is denied the live checkout and gets analyze answers in copy paths, its arguments translated before the unconverted-repository refusal reads them. A deleted committed file is a valid target. The dependency collector still reads the live checkout, given only the named files that exist, until the audit runner replaces it.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the review-snapshot module with the builder, left-out listing, identity, translation and removal, with its tests. Nothing uses it yet. — ↩ rollbackable
2. Add the optional repository view to the declared read-only session options, the deny rule and the view given to the session's insrc server, refusing it for other providers and unreliable path characters; existing callers are unchanged. — ↩ rollbackable
3. Make the insrc server started with a view translate analyze calls before its unconverted-repository refusal and forward them through the translation. — ↩ rollbackable
4. Move the code pass, round hooks and review onto the snapshot: confirm findings against it, add the scope to the report and markdown, derive receipt identity from it and remove the live identity re-verification. — ↩ rollbackable
5. Make the step handler create and remove the copy around the review, accept a deleted committed file as a target and give the previous collector only the named files that exist. — ↩ rollbackable
6. Run the live session check and measure the copy of a large repository. — ↩ rollbackable

**Backward compat:** The security review tool's request and its two replies keep their shape; the report gains the scope, outOfScopeFindings and unconfirmedFindingIds fields, and its markdown gains a scope section. runSecurityReview, the round hooks and the code pass change signature, and every caller is in the repository and changes with them. Receipt identities derived from content differ from earlier ones for the same files, so earlier standalone records are not continued; nothing stored is rewritten. A model selection that is not claude can no longer run the code pass, which in practice was already the case, and a repository whose path holds '?', '{', '}' or a backslash can no longer be reviewed. The insrc server and read-only sessions behave as before when no view is given.

## 10. Alternatives considered

### 10.1 a1: Write raw objects into a plain folder, and translate paths in the session's own analyze server — **CHOSEN**

A folder without git metadata, written object by object; the review session's insrc child rewrites paths in and out.

The builder lists the commit's tree and writes each object's raw bytes into an owner-only folder under the daemon's temporary folder, then writes the named files as they are now, and lists left-out content by reading names and bytes without any git command that can run a filter. The review rounds and report take the snapshot. The code round's session starts in the copy with a deny rule over the live checkout, and its insrc server child is told the copy's view, forwards analyze calls as the registered repository and rewrites paths in requests and answers.

### 10.2 a2: Let git make the copy

A detached worktree, a local clone or an archive of the commit, with the named files copied over it.

The builder asks git for a worktree, a clone or an archive of the latest commit in a temporary folder, copies the named files over it and removes it afterwards. Translation of analyze paths is as in the first shape.

**Rejected because:** A worktree or clone runs checkout filters without permission and writes into the repository's git data, against k4 and ac59; an archive applies export rules that change the content, against ac53; and a worktree was ruled out by the recorded decision.

### 10.3 a3: Plain folder, with the daemon translating paths

The same copy, but the step protocol carries the copy's view and the daemon's analyze handlers translate.

The folder is written as in the first shape. The session's insrc child passes the copy's view in the context of each forwarded call, and the daemon's analyze handlers resolve the registered repository, map incoming paths and rewrite their own results before answering.

**Rejected because:** Translating in the daemon changes the step protocol and every analyze handler for one caller, and a daemon that ignores the view would answer with live paths, leaving ac56 and k19 only partly met.

## 11. References

- **[[c1]]** `code` `src/workflow/security-review/handle-security-review-step.ts:353` — "const advisoryEvidence = await collectAdvisories(repoPath, targets);"
- **[[c2]]** `code` `src/workflow/security-review/run-security-review.ts:269` — "await verifyContentIdentityMatch(repoPath, targets, opts.advisoryEvidence);"
- **[[c3]]** `code` `src/agent/providers/cli-provider.ts:148` — "export const READ_ONLY_SESSION_ANALYZE_TOOLS: readonly string[] = ['mcp__insrc__insrc_analyze', 'mcp__insrc__insrc_analyze_step'];"
- **[[c4]]** `code` `src/mcp/server.ts:263` — "const refusal = tool === 'insrc_analyze' ? undefined : repoSchemaRefusalOfInput(rawArgs);"
- **[[c5]]** `code` `src/daemon/tools/git-isolation.ts:11` — "export function gitEnvironment(): NodeJS.ProcessEnv {"
- **[[c6]]** `doc` `docs/plans/language-coverage-decisions.md:20` — "**No indexing of snapshots.** The code on the working branch is already indexed."
- **[[c7]]** `doc` `docs/plans/language-coverage-decisions.md:160` — "- The read-blocking rule given to the review session must be written `Read(//<absolute path>/**)`."
- **[[c8]]** `prior-artifact` `.insrc/artifacts/HLD-e2b0c8b9b30b6a93.json`
- **[[c9]]** `prior-artifact` `.insrc/artifacts/DEF-e2b0c8b9b30b6a93.json`
- **[[c10]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts:665` — "const contentIdentity = await computeContentIdentity(repoPath, targets);"
- **[[c11]]** `doc` `docs/plans/language-coverage-decisions.md:164` — "- Where git keeps a submodule's store (observed 2026-12-04, git 2.53.0): a repository that already"

## Citations

- **[[c1]]** `code` `src/workflow/security-review/handle-security-review-step.ts:353` — "const advisoryEvidence = await collectAdvisories(repoPath, targets);"
- **[[c2]]** `code` `src/workflow/security-review/run-security-review.ts:269` — "await verifyContentIdentityMatch(repoPath, targets, opts.advisoryEvidence);"
- **[[c3]]** `code` `src/agent/providers/cli-provider.ts:148` — "export const READ_ONLY_SESSION_ANALYZE_TOOLS: readonly string[] = ['mcp__insrc__insrc_analyze', 'mcp__insrc__insrc_analyze_step'];"
- **[[c4]]** `code` `src/mcp/server.ts:263` — "const refusal = tool === 'insrc_analyze' ? undefined : repoSchemaRefusalOfInput(rawArgs);"
- **[[c5]]** `code` `src/daemon/tools/git-isolation.ts:11` — "export function gitEnvironment(): NodeJS.ProcessEnv {"
- **[[c6]]** `doc` `docs/plans/language-coverage-decisions.md:20` — "**No indexing of snapshots.** The code on the working branch is already indexed."
- **[[c7]]** `doc` `docs/plans/language-coverage-decisions.md:160` — "- The read-blocking rule given to the review session must be written `Read(//<absolute path>/**)`."
- **[[c8]]** `prior-artifact` `.insrc/artifacts/HLD-e2b0c8b9b30b6a93.json`
- **[[c9]]** `prior-artifact` `.insrc/artifacts/DEF-e2b0c8b9b30b6a93.json`
- **[[c10]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts:665` — "const contentIdentity = await computeContentIdentity(repoPath, targets);"
- **[[c11]]** `doc` `docs/plans/language-coverage-decisions.md:164` — "- Where git keeps a submodule's store (observed 2026-12-04, git 2.53.0): a repository that already"
