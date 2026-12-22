<!-- insrc:artifact LLD-ceb5eb0d010941f0-s12 -->

# LLD: STORY-ceb5eb0d010941f0-s12 — Security bootstrap on repository registration

## Summary

**Epic:** `language-owned-coverage-foundation-reviews`
**HLD base run:** `wf-1796474811055-9c4l91`
**HLD effective hash:** `71d88bcb48bb...`
**Tracker:** [insors-ai/insrc#553](https://github.com/insors-ai/insrc/issues/553)

When a repository is registered, or the daemon starts, or a build finds a language not set up, the daemon prepares that repository's language patterns in the background. Set-up runs wait in the same one-at-a-time queue as Generate again in Review settings and have the same time limit. A build never waits: it asks once, is told the set-up has started, is waiting for a person's approval, or cannot proceed, and is run again later. While REVIEW_ENABLED is off, registration and daemon start prepare nothing; the build's route keeps working.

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
10. [UX](#10-ux)
11. [References](#11-references)
12. [Open questions](#12-open-questions)

## 1. HLD context

> See **HLD-ceb5eb0d010941f0** § 2. Framework summary

**Rollout phase:** <not in any phase>
**Consumes:** `sc4` (Per-repository review settings)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Reworking the existing module and its draft test units to the handler contract, including removal of the shared marker catalogue and any shared file-name rule; the description schema and its checker; the registry's refusal messages; the shipped list of units; the schema-version rule; the semver, Go module and custom orderings; how the review settings record is stored under the repository's own entry in the daemon's settings file, validated on read and written on the existing serialised writer queue with a new typed writer beside the flat key writer. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: The private copy tooling runs in and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms and how each platform is proven on a real machine before it is recorded, cancellation and the guidance for enabling permission. — owns `sc5`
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

### 2.1 `repo.add`

```typescript
'repo.add': (params: { path: string; steering?: SteeringSelection }) => Promise<{ ok: true; steering?: unknown; mcp?: unknown; buildDefaults: BuildDefaultsOutcome }>
```

**Parameters:**
- `params: { path: string; steering?: SteeringSelection }` — The registration request, unchanged.

**Returns:** `{ ok: true; steering?: unknown; mcp?: unknown; buildDefaults: BuildDefaultsOutcome }` — Unchanged; no bootstrap field.

**Errors:**
- `Error('Cannot add repository: ...')` when Unchanged: an invalid path. A bootstrap that cannot start or fails is logged and never raised.

**Preconditions:**
- Registration and indexing queueing succeeded.

**Postconditions:**
- After applyBuildDefaults the handler sends the in-daemon security.bootstrap.run with no languages, without awaiting it, catching and logging every failure. The method itself does nothing while REVIEW_ENABLED is false, and otherwise decides on the shared-state thread whether anything is needed.
- The registration is not delayed by the bootstrap, which approves nothing.

### 2.2 `writeRepoEntryKeys`

```typescript
writeRepoEntryKeys(repoPath: string, patch: EntryPatch, configPath?: string, seams?: StoreSeams): Promise<WriteResult>
```

**Parameters:**
- `repoPath: string` — The registered repository.
- `patch: EntryPatch` — { securityBootstrapVersion: <non-negative integer> } and nothing else.

**Returns:** `Promise<WriteResult>` — ok or a failure code.

**Errors:**
- `WriteResult failure` when The file cannot be written or read strictly; the flag stays as it was.

**Preconditions:**
- The run finished, no language in use is left needing a bootstrap and the repository is still registered.

**Postconditions:**
- The flag is the last write of a run.

### 2.3 `readRepoEntry`

```typescript
readRepoEntry(repoPath: string, configPath?: string): ReadResult
```

**Parameters:**
- `repoPath: string` — The registered repository.

**Returns:** `ReadResult` — The strict read; a missing file means no flag.

**Postconditions:**
- A malformed flag value is treated as unreadable, never as no flag, and is never overwritten.

### 2.4 `validateRepoSetting`

```typescript
validateRepoSetting(key: string, value: unknown, table?: readonly RepoFieldDef[]): RepoSettingCheck
```

**Parameters:**
- `key: string` — The key a generic settings call names.

**Returns:** `RepoSettingCheck` — unknown-key for securityBootstrapVersion, which is not a row of the table.

**Postconditions:**
- The generic settings call can neither set nor clear the flag.

### 2.5 `Gatherer.gather`

```typescript
gather(request: GatherRequest): Promise<GatherResult>
```

**Parameters:**
- `request: GatherRequest` — For a check: stored-only patterns, graphs off, no model call. For a run: settle, graphs off, one language at a time, with the signal the queue aborts at the time limit.

**Returns:** `Promise<GatherResult>` — One UnitRun per language, with its settled scopes and claimed projects. A language is in use when it has at least one scope, of any status, or a claimed project. An unavailable scope carries modelUnreachable when only the model call failed.

**Errors:**
- `AbortError` when The run's time limit passed; no flag is written.

**Preconditions:**
- The bootstrap never enables the permission gate.

**Postconditions:**
- The gatherer and settler approve nothing.
- A held or unavailable language is seen through its scopes although it claims nothing.

### 2.6 `ReviewSettingsStore.read`

```typescript
read(repoPath: string): ReviewSettings | SettingUnreadable
```

**Parameters:**
- `repoPath: string` — The registered repository.

**Returns:** `ReviewSettings | SettingUnreadable` — Among the rest, each language record's stored pattern versions, bootstrapFailures, approved files and undone files.

**Errors:**
- `SettingUnreadable` when The record cannot be read; check, run and requestApproval answer unreadable.

**Postconditions:**
- A language is stopped when its bootstrapFailures count is three or more and atVersion equals its descriptor's bootstrapVersion.
- A language is set up before only when its record holds at least one stored pattern version; a record that holds failures and no version counts as never set up.

### 2.7 `ReviewSettingsStore.apply`

```typescript
apply(repoPath: string, change: ReviewSettingsChange): Promise<{ readonly ok: true } | { readonly ok: false; readonly detail: string }>
```

**Parameters:**
- `repoPath: string` — The registered repository.
- `change: ReviewSettingsChange` — set-bootstrap-result: { languageId, outcome: 'failed' | 'succeeded', reason?, atVersion } (AMD-ceb5eb0d010941f0-18).

**Returns:** `Promise<{ ok: true } | { ok: false; detail }>` — Whether the count was recorded.

**Errors:**
- `{ ok: false }` when The write is refused or fails; the delegate logs it and the run's own answer stands.

**Preconditions:**
- 'failed' carries a non-empty reason.

**Postconditions:**
- The delegate records 'failed' for a language whose own set-up failed or ran out of time, and 'succeeded' only when the record holds failures.
- Nothing is recorded for a language whose only unavailable scopes carry modelUnreachable.
- As the first design states, a 'failed' result for a language with no record creates one with no pattern version.

### 2.8 `hubApprovalGate`

```typescript
hubApprovalGate(hub: Pick<HubClient, 'request' | 'send'>): ApprovalGate
```

**Parameters:**
- `hub: Pick<HubClient, 'request' | 'send'>` — The worker's channel to the main thread.

**Returns:** `ApprovalGate` — The worker's ask, unchanged. The delegate's approval port uses it and adds the two operations of the data model.

**Preconditions:**
- Installed at worker start.

**Postconditions:**
- ask never rejects: a failed channel answers 'no-client'.

### 2.9 `ApprovalBroker.ask`

```typescript
ask(request: ApprovalRequest, signal?: AbortSignal): Promise<ApprovalAnswer | ApprovalDenial>
```

**Parameters:**
- `request: ApprovalRequest` — The language set-up request, with languageSetup set and expiresAt = now plus review.bootstrap.approvalWaitMinutes (default 5).
- `signal: AbortSignal` _(optional)_ — Not passed: the request outlives the build call that raised it.

**Returns:** `Promise<ApprovalAnswer | ApprovalDenial>` — approve, or declined, timed-out or no-client.

**Preconditions:**
- The delegate has no request of its own pending for the repository and language, and the approval port reports a connected screen.
- The request is asked of the broker directly, not through the tool executor, so the common-approval setting never answers it.

**Postconditions:**
- Only an approve answer starts the set-up and approval; every other result changes nothing and counts no failure.
- The broker times the request from its expiresAt, so the configured wait needs no broker change.

### 2.10 `approval.subscribe`

```typescript
'approval.subscribe': stream of 'gate' frames of type ApprovalGateFrame
```

**Returns:** `ApprovalGateFrame` — request and cancel as today, plus an outcome frame after a language set-up was approved.

**Preconditions:**
- The client is subscribed when the request is raised, or subscribes while it is pending.

**Postconditions:**
- A client that does not know the outcome frame ignores it.

### 2.11 `approval.answer`

```typescript
'approval.answer': (params: { requestId: string; decision: 'approve' | 'decline' }) => Promise<{ accepted: boolean }>
```

**Parameters:**
- `params: { requestId: string; decision: 'approve' | 'decline' }` — The person's choice, unchanged.

**Returns:** `Promise<{ accepted: boolean }>` — false when the request is no longer open.

**Errors:**
- `Error` when Unchanged: malformed params.

**Preconditions:**
- Sent only from a person's key press or click; no MCP tool exposes it. That an agent does not call it on the socket is a written rule, with no daemon check (decision 60).

**Postconditions:**
- The first answer wins; the other screens receive cancel with reason answered.

### 2.12 `repo.reviewSettings.get`

```typescript
(params: { repo: string }) => Promise<{ ok: true; screen: ReviewSettingsScreen } | RpcRefusal>
```

**Parameters:**
- `repo: string` — The repository of the approved request.

**Returns:** `{ ok: true; screen } | RpcRefusal` — The daemon reads the language's pending files, each with undoneAt when a person undid it.

**Errors:**
- `RpcRefusal` when As the sixth design states; the outcome reports it and nothing is approved.

**Preconditions:**
- Called by the daemon's follow-up through the same handler the screens use, after the run completed.

**Postconditions:**
- Changes nothing.

### 2.13 `repo.reviewSettings.apply`

```typescript
(params: { repo: string; change: ScreenChange }) => Promise<{ ok: true; screen: ReviewSettingsScreen } | RpcRefusal>
```

**Parameters:**
- `repo: string` — The repository of the approved request.
- `change: ScreenChange` — approve-patterns with exactly the pending files that carry no undoneAt; the VS Code card's Undo sends undo-approval with exactly the files the outcome lists.

**Returns:** `{ ok: true; screen } | RpcRefusal` — The screen after the change.

**Errors:**
- `RpcRefusal` when refused when a file is no longer dropped (or, for undo, no longer approved); nothing is changed.

**Preconditions:**
- The approval follows a person's approve answer.

**Postconditions:**
- A file that carries undoneAt is never approved by this flow.
- Approving or undoing clears the language's failure count (the writer's rule).

## 3. Data model changes

### 3.1 `SecurityBootstrapDelegate` — new

One module with three operations, hosted on the daemon's one shared-state thread. A language is in use when a gather gives it at least one settled scope, of any status, or a claimed project; one rule used by all three operations. It is stopped when its record holds three or more failures at its descriptor's current bootstrapVersion. It was set up before only when its record holds a stored pattern version. check(repoPath, options?) answers not-needed, needed (cause no-flag or language-newer, with the ids of the languages in use) or unreadable, from a stored-only gather, comparing each language's bootstrapVersion with the flag. With the build-time option it also answers, per language in use, stopped, never-set-up, pending-approval (dropped files that are neither approved nor undone exist), only-undone, no-patterns (a scope is unavailable for the tool version in use) or set-up. run({ repoPath, languages? }) is used by registration and the daemon start: it puts one job on the sixth design's queue and resolves when that job ends. Inside its turn it settles one language at a time with model calls one at a time and leaves stopped languages alone. With no languages it first checks and answers completed without settling when nothing is needed. A language is prepared when its run completed and none of its scopes is unavailable; a held scope is prepared, because its patterns are stored and only the approval is waiting. It answers completed, partial, stopped (every language it was asked for is stopped, with the message), timed-out, already-running (a set-up job for this repository is waiting or running), unreadable, failed-to-record or not-enabled, writes the flag last, as the registry's highest bootstrapVersion, only when no language in use is left needing a bootstrap, approves nothing and never changes the tooling permission. requestApproval({ repoPath, languageId }) is the one call a build makes. It never waits for a model call or a run and answers at once, with the message the build error shows: requested or already-pending (a person's approval is asked for, when the language was never set up or has files waiting); started (it was set up before, nothing waits for a person and it has no patterns for the tool version in use: the delegate queues the run itself and does not await it); in-progress (a set-up or Generate again for it is waiting or running); stopped; no-client; only-undone; not-needed (nothing to set up, the build goes on); or unreadable. A stopped language raises no request and no approval card (decision 77): the message gives the last reason and names Generate again in Review settings. The delegate keeps in memory why the last attempt for a repository and language did not finish, and puts it in the started message. After an approve answer it queues a run for that language, reads the screen, approves the pending files without undoneAt through the Review settings handlers, and sends the outcome frame.

**Call sites:**
- `src/daemon/handler-runtime.ts:360`
- `src/daemon/main.ts:429`

### 3.2 `set-up failure count (sc4 bootstrapFailures)` — invariant-change

The delegate is what writes it. After each language of a set-up run: 'failed' with the reason and the language's bootstrapVersion when its own set-up failed, could not run or left an unavailable scope that does not carry modelUnreachable; 'succeeded' when it was prepared and the record holds failures; nothing, neither way, when every unavailable scope of an otherwise completed language carries modelUnreachable (decision 76). When the time limit passes, the language being set up at that moment gets 'failed' with a reason naming the limit (decision 75), also when the model call was still waiting; languages not reached get nothing. A run ended by a daemon stop writes nothing. A declined or expired request writes nothing. A Generate again that fails or passes the time limit records nothing, as the sixth design has it. The count goes back to zero by success, by an approve or undo naming the language, by a finished Generate again in Review settings (decision 71), or by a release that changes the language's bootstrapVersion.


### 3.3 `ReviewRunQueue (the sixth design's one queue)` — new

Owned and built by Story s6, stated here as what this Story needs of it. One queue for the whole daemon, one job at a time in the order asked, taking both Generate again and set-up runs (decision 85). The queue, not the job, applies the time limit to every job (decision 97): it reads review.bootstrap.timeoutMinutes when a job's turn begins and aborts that job's signal when it passes, so the signal means the time limit and nothing else; a waiting job is not being timed. It answers, for a repository and language, whether a job is waiting or running, so that requestApproval can say so and Review settings can show it. It has no cancel. It lives on the shared-state thread with the Review settings handlers and the delegate.

```
+ interface ReviewRunQueue { add<T>(job: { readonly repoPath: string; readonly languageIds?: readonly string[]; readonly kind: 'set-up' | 'regenerate' }, run: (signal: AbortSignal) => Promise<T>): Promise<T>; find(repoPath: string, languageId?: string): 'waiting' | 'running' | undefined }
+ on ReviewSettingsServices: readonly queue: ReviewRunQueue
```


### 3.4 `REVIEW_ENABLED` — new

One constant in one shared module, false until the review framework is integrated; not a setting (decision 90, on the reading recorded there). Created by the first Story built that needs it, expected to be s6. This Story reads it in one place, the security.bootstrap.run method, which answers not-enabled and does nothing while it is false, so registration and daemon start prepare nothing. requestApproval, the runs it leads to and Review settings' approvals, undo and Generate again do not read it (decisions 91 and 92). The delegate takes the value as a part, so tests set it either way.

```
+ export const REVIEW_ENABLED: boolean = false
```

**Call sites:**
- `src/daemon/handler-runtime.ts:360`
- `src/daemon/main.ts:429`

### 3.5 `SettledScope.modelUnreachable (sc6)` — field-add

An optional boolean on a settled scope, proposed for sc6 by AMD-ceb5eb0d010941f0-26. Story s3 sets it when the model cannot be reached and it is the scope's only reason for being unavailable. The delegate only reads it.

```
+ modelUnreachable?: boolean   // on SettledScope
```


### 3.6 `daemon settings review.bootstrap.timeoutMinutes and review.bootstrap.approvalWaitMinutes` — new

Two rows of the settings catalog, whole numbers of minutes: the time limit of one job of the queue, a set-up run or a Generate again (default 60, decisions 64 and 97), and how long a set-up approval request waits (default 5, decision 66). Read when a job's turn begins and when a request is raised. Absent, unreadable or not a whole number from 1 to 1440 gives the default, and a bad value is logged. The time-limit row is added by whichever of s6 and this Story is built first, expected to be s6.

```
+ review.bootstrap.timeoutMinutes (number, 60); review.bootstrap.approvalWaitMinutes (number, 5)
```

**Call sites:**
- `src/config/config-catalog.ts:119`
- `src/daemon/approval-broker.ts:29`
- `src/daemon/tools/approval-policy.ts:121`

### 3.7 `repo-config entry key securityBootstrapVersion` — field-add

A non-negative integer in the repository's own entry; absent means never bootstrapped; any other value is unreadable. Not a repoFields row. repo.remove leaves the entry, so the flag survives a new registration, and an older daemon keeps it as an unknown key.

```
+ securityBootstrapVersion?: number
```

**Call sites:**
- `src/workflow/config/repo-config-store.ts:224`
- `src/workflow/config/repo-config-store.ts:109`
- `src/daemon/handler-runtime.ts:430`

### 3.8 `LanguageDescriptor.bootstrapVersion` — field-add

The number at which a language's security data last changed, proposed for sc1 by AMD-ceb5eb0d010941f0-11. Required; shipped units start at 1.


### 3.9 `security.bootstrap.run and security.bootstrap.requestApproval (in-daemon methods)` — new

Two methods added to the in-daemon-only set served on the shared-state thread: the socket answers them as unknown, so no client or agent can start a run or raise a request directly. repo.add and the boot pass call run; Story s11's build gate calls requestApproval and nothing else. Serving both, and the Review settings methods, on the one shared-state thread makes the queue and the pending maps cover the whole daemon; the sixth design's repo.reviewSettings methods are session-class and would otherwise be served by any session worker, so their prefix joins the shared-state families. Both new methods refuse an unregistered path and an unknown language.

**Call sites:**
- `src/daemon/threads/method-class.ts:346`
- `src/daemon/threads/method-class.ts:375`
- `src/daemon/threads/session-routing.ts:46`

### 3.10 `daemon boot pass` — new

A fire-and-forget step after step 5c: for each registered repository, one at a time, security.bootstrap.run with no languages, awaited before the next, so that jobs a build or a person asks for can take turns between repositories. It never delays boot-ready, and does nothing while REVIEW_ENABLED is false.

**Call sites:**
- `src/daemon/main.ts:429`

### 3.11 `ApprovalExchange` — new

What the delegate needs of the one broker, from whichever thread it runs on: ask, whether any screen is connected, and send an outcome frame. On a worker, ask is the existing hub gate and two hub operations are added beside approval.ask and approval.cancel: a request that answers whether any client is subscribed, and a one-way message that has the main thread's broker send the frame to every subscriber. With daemon threads off it is the broker itself. No pending accessor is needed: the delegate is the only raiser of these request ids and keeps its own pending map; when its worker goes, the main thread cancels the requests that worker raised. If the connected-screen question cannot be answered, the answer is no.

```
+ interface ApprovalExchange extends ApprovalGate { hasSubscriber(): Promise<boolean>; announce(frame: ApprovalOutcomeFrame): void }
+ hub operations 'approval.subscribed' (request) and 'approval.announce' (one way)
```

**Call sites:**
- `src/daemon/threads/approval-hub.ts:37`
- `src/daemon/threads/approval-hub.ts:70`
- `src/daemon/threads/main-services.ts:159`
- `src/daemon/threads/worker-entry.ts:87`
- `src/daemon/approval.ts:72`

### 3.12 `ApprovalRequest.languageSetup` — field-add

An optional field that marks a request as a language set-up and carries what the screens show. The request has toolId security.bootstrap, approvalClass common, the repository path, the language id in arguments, a daemon-written reason that says what approving does, and a requestId built from the repository and language, so only one can be pending. A client that does not know the field shows the request as it shows any other, and the reason tells the person what they are approving.

```
+ languageSetup?: { languageId: string; undone: number }
```

**Call sites:**
- `src/shared/types.ts:1054`

### 3.13 `ApprovalGateFrame outcome` — field-add

A third frame type, sent to every subscribed client once the approved set-up finishes or fails. Clients of today act only on request and cancel and ignore it. It is not stored or replayed: a client that was not connected sees the result in Review settings.

```
+ { type: 'outcome'; requestId: string; repoPath: string; languageId: string; status: 'approved' | 'nothing-to-approve' | 'failed'; approved: readonly string[]; leftOut: number; message?: string }
```

**Call sites:**
- `src/shared/approval-stream.ts:42`

### 3.14 `ApprovalBroker accessors` — field-add

Whether any client is subscribed, and a send of an outcome frame to every subscriber. The broker's request, answer, timeout and replay rules are unchanged.

**Call sites:**
- `src/daemon/approval-broker.ts:41`
- `src/daemon/approval.ts:72`

### 3.15 `Language set-up card (VS Code)` — new

A request with languageSetup is shown as a card in an open insrc chat panel, separate from the agent permission card and its queue; with no panel open it is the existing notification. The card is drawn only from daemon frames, never from an agent's tool result. Approve sends approval.answer and the card shows that the language is waiting its turn or being set up. The outcome frame turns it into a list of the approved files, the number of undone files left out, Undo approval (with a confirmation, through repo.reviewSettings.apply) and a button that opens Review settings. There is no cancel button for the set-up (decision 63). It starts no agent turn; the person asks for the build to be run again.

**Call sites:**
- `vscode-plugin/src/chat/approval-subscribe.ts:125`
- `vscode-plugin/src/chat/render-registry.ts:709`

### 3.16 `Language set-up prompt (terminal UI)` — new

The existing inline prompt, for a request with languageSetup, shows the language, the repository, what approving does, the number of undone files not included and the time left; y approves and n declines. Then one status line says the language is waiting its turn or being set up, and the outcome frame replaces it with the result and the approved files; undo is in the Review settings screen. There is no cancel key for the set-up.

**Call sites:**
- `src/cli/ui/ApprovalPrompt.tsx:23`

## 4. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc1` | consumes | Reads each unit's languageId and bootstrapVersion (AMD-ceb5eb0d010941f0-11). |
| `sc4` | consumes | The delegate reads the settings (an unreadable record stops it), writes the failure count with set-bootstrap-result (AMD-ceb5eb0d010941f0-18) and approves only through the Review settings handlers, the same path as the screens, in the shape of AMD-ceb5eb0d010941f0-14 and -16; the consumer row is AMD-ceb5eb0d010941f0-12. |
| `sc6` | consumes | Settling is done by the settler behind the gatherer; the delegate adds no settling logic. A scope's status says whether a language is prepared, and its modelUnreachable field, set by Story s3, says whether a failure is counted. |
| `sc7` | consumes | Gatherer.gather finds the languages in use from their scopes and claimed projects (stored-only) and prepares them (settle), graphs off. |
| `sc5` | consumes | Passes the repository's permission gate unchanged and never sets the permission. |

## 6. Error paths

**Error cases**

- **The hand-off from repo.add or the boot pass to security.bootstrap.run is refused or fails.** (recoverable)
  - Detection: The sent request's promise rejects and is caught.
  - Response: A warning names the repository and reason; registration returns as usual and the flag is unchanged. Nothing is counted.
  - User impact: The repository is prepared at the next daemon start or when a build asks.
- **repo-config.json or the review record is unreadable or malformed, or the flag is not a non-negative integer.** (recoverable)
  - Detection: readRepoEntry or ReviewSettingsStore.read reports unreadable, or the value fails the integer check.
  - Response: check, run and requestApproval answer unreadable, write nothing, queue nothing and raise nothing.
  - User impact: The build error names the settings as unreadable.
- **A language fails or cannot run while others finish, for a reason other than reaching the model, including a model answer that does not pass the checks.** (recoverable)
  - Detection: Its UnitRun is failed or could-not-run, or one of its scopes is unavailable without modelUnreachable.
  - Response: run answers partial naming it, records 'failed' with the reason for that language, writes no flag; finished languages keep their patterns.
  - User impact: Retried at the next daemon start or when a build asks, up to three failures in a row.
- **The model cannot be reached: no connection, the model is not installed, or the request errors.** (recoverable)
  - Detection: Every unavailable scope of the language carries modelUnreachable.
  - Response: The job answers partial naming the language and the reason, records nothing for it either way and writes no flag; the reason is kept in memory for the next build's message, and a follow-up to an approval sends a failed outcome with it.
  - User impact: It is tried again at the next daemon start or when a build asks, for as long as the model stays unreachable.
- **A language has failed three times in a row at its current bootstrapVersion.** (recoverable)
  - Detection: Its record's bootstrapFailures count is three or more and atVersion equals the descriptor's bootstrapVersion.
  - Response: run leaves it alone and calls no model for it; a run asked only for stopped languages answers stopped; requestApproval raises no request, queues nothing and answers stopped with the last reason.
  - User impact: No approval card is shown; Review settings shows 'set-up failed, not retrying' with the reason and the build error names Generate again there.
- **A language cannot say what tools apply, so the settler answers one unavailable scope for the root whether or not the repository uses it.** (recoverable)
  - Detection: The language has an unavailable scope although its run completed; the scope's detail names the inspection.
  - Response: It counts as in use and as failed; after three in a row it is stopped. Nothing is guessed about whether the repository uses it.
  - User impact: The person sees which language could not inspect and why.
- **A set-up job passes the time limit.** (recoverable)
  - Detection: The queue's timer for that job fires and aborts the signal the job was given.
  - Response: The language being set up at that moment gets 'failed' with a reason naming the limit, also when it was waiting on the model; the run answers timed-out, writes no flag and sends no further model call. Languages already finished keep their patterns and results.
  - User impact: It counts as one of the three failures for that language.
- **A Generate again passes the time limit.** (recoverable)
  - Detection: The same timer of the queue aborts its signal.
  - Response: The sixth design ends that run as failed with a reason naming the limit; no failure is counted and stored patterns stay as the settler left them.
  - User impact: Review settings shows the failed run; the person can ask again.
- **A job does not end when its signal is aborted.** (recoverable)
  - Detection: Its promise has not settled after the abort.
  - Response: The queue gives the next job its turn only when this one has settled, so two model calls never overlap; the daemon logs the job that is over its limit. The build of this Story tests that the settler ends on abort.
  - User impact: Later set-ups and Generate again wait until it ends or the daemon restarts.
- **The daemon stops while a job is running or waiting.** (recoverable)
  - Detection: The process or its shared-state thread ends; no queue timer has fired.
  - Response: Nothing is written: no flag and no failure. The queue and the pending requests are lost.
  - User impact: The next daemon start, if REVIEW_ENABLED is on, or the next build asks again.
- **The failure count cannot be recorded.** (recoverable)
  - Detection: ReviewSettingsStore.apply returns ok false.
  - Response: The refusal is logged; the run's answer and the other languages stand.
  - User impact: That failure is not counted, so the language is tried once more than the rule allows.
- **The flag cannot be written after the run.** (recoverable)
  - Detection: writeRepoEntryKeys returns a failure.
  - Response: run answers failed-to-record; patterns are kept.
  - User impact: The next start repeats the check from stored patterns.
- **The repository is removed while its job is waiting or running.** (recoverable)
  - Detection: The delegate checks the path is still registered when the job's turn begins and again before the flag write.
  - Response: A job not yet started ends without a model call; a running one writes no flag. A pending request and an unfinished follow-up approve nothing.
  - User impact: A new registration runs it again.
- **A time setting is not a whole number from 1 to 1440, or the settings file cannot be read.** (recoverable)
  - Detection: The value fails the range check when it is read.
  - Response: The default is used (60 minutes for a job, 5 for an approval) and a bad value is logged.
  - User impact: The configured value has no effect until corrected.
- **The stored-only gather a build's request needs throws.** (recoverable)
  - Detection: requestApproval's gather rejects.
  - Response: requestApproval refuses with the reason; nothing is queued, raised or counted.
  - User impact: The build fails showing why the check could not be made.
- **A run the delegate started for a build fails.** (recoverable)
  - Detection: Nothing awaits it; the delegate sees the job's answer.
  - Response: The answer is logged, a failure is recorded or not by the same rules as any run, and the reason is kept in memory.
  - User impact: The next build's message gives that reason, and after three counted failures says the language has stopped.
- **A build needs approval and no VS Code window or terminal UI is connected.** (recoverable)
  - Detection: The approval port reports that no client is subscribed.
  - Response: No request is raised and nothing is queued; the outcome is no-client.
  - User impact: The build error says to open VS Code or the insrc terminal UI and run the build again.
- **The delegate's thread cannot ask the main thread whether a screen is connected.** (recoverable)
  - Detection: The hub request rejects.
  - Response: Answered as no screen connected: no request is raised, the outcome is no-client and the failure is logged.
  - User impact: The build error says to open a screen and run again; the log shows the real cause.
- **The channel to the main thread fails after the request was raised, or the delegate's worker is gone.** (recoverable)
  - Detection: The hub gate answers no-client, or the main thread cancels the requests of a closed channel.
  - Response: Nothing is run or approved; the screens get the existing cancel frame where the broker still holds the request.
  - User impact: The next build raises it again.
- **The person declines, does not answer within the configured wait, or the last screen closes.** (recoverable)
  - Detection: ask resolves declined, timed-out or no-client.
  - Response: Nothing is run, approved or counted as a failure; the daemon logs which; the screens get the existing cancel frame.
  - User impact: The next build raises the request again.
- **The run after an approval does not complete.** (recoverable)
  - Detection: The queued job answers anything but completed for the language.
  - Response: The screen is not read and nothing is approved; the outcome frame is failed with the reason.
  - User impact: The person sees why and can run the build again.
- **Reading the pending files or applying the approval is refused after the run.** (recoverable)
  - Detection: The get or apply handler answers a refusal, or the screen is unreadable.
  - Response: The outcome frame is failed with those words; apply is all or none.
  - User impact: Nothing is approved; Review settings shows the current state.
- **A screen was closed, or reconnected, before the outcome was sent, or the outcome message cannot cross to the main thread.** (recoverable)
  - Detection: It is not among the subscribers when the frame is sent, or the one-way send fails.
  - Response: The frame is not replayed; the daemon logs the result.
  - User impact: The person sees the approved files in Review settings.
- **An answer arrives for a request that has expired or was answered on the other screen.** (recoverable)
  - Detection: approval.answer returns accepted false.
  - Response: The screen says the request was no longer open.
  - User impact: Nothing happens twice.
- **Undo from the VS Code card is refused, for example because a file was already undone in Review settings.** (recoverable)
  - Detection: apply answers refused.
  - Response: The card says so and offers Review settings; nothing changes.
  - User impact: The person sees the current state there.
- **requestApproval names a repository that is not registered or a language the daemon does not know.** (recoverable)
  - Detection: Both are checked before anything else.
  - Response: It refuses with a code; nothing is queued or raised.
  - User impact: The build error shows the refusal.
- **A repository path or file name holds markup or hidden characters.** (terminal)
  - Detection: Card and prompt tests render hostile strings.
  - Response: Both screens draw every value as text with control, bidirectional and zero-width characters made visible; calls send the stored values.
  - User impact: A hostile name cannot change what the person is asked.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A repository registered while REVIEW_ENABLED is false. | Nothing is queued and no flag is written; a build later asks for the language by requestApproval as usual. |
| REVIEW_ENABLED turned on in a release, with repositories registered before it. | The next daemon start prepares each one that has no flag. |
| A newly registered repository with the flag on: nothing is stored, so no language claims a project. | Every language with a scope is in use; the run settles them and writes the flag once each is prepared. |
| An update raises a language's bootstrapVersion and changes its defaults, so its stored patterns are no longer usable and it claims nothing. | It is still in use through its scope, so the start-up check finds it needed and runs it; a build that meets it first gets started. |
| A stopped language whose bootstrapVersion a release then changes. | It is no longer stopped; the next failure starts the count again at one. |
| A language with two failures that then succeeds. | Its failures are removed. |
| A language with two failures whose next run cannot reach the model. | The count stays at two. |
| A language with one scope unavailable because the model was unreachable and another because an answer failed the checks. | It counts as one failure. |
| A language whose record holds a failure and no stored version. | It counts as never set up: a build raises the approval request and does not start a run by itself. |
| The daemon starts many times with the local model off. | No language is stopped; each start tries again and writes no flag. |
| Approve or undo in Review settings for a stopped language that has waiting files, or a finished Generate again. | Its count is cleared and it is set up again at the next daemon start or when a build asks. |
| One language stopped and the others prepared. | No flag is written; each start runs the check, settles the others from stored patterns and leaves the stopped one alone. |
| The time limit passes during the first stored-only check, before any language is being set up. | No failure is counted against any language. |
| A build for a language never set up. | The build fails at once and a request is raised; approving queues the set-up and then approves whatever it drops. |
| A build for a language set up before, with nothing waiting and no patterns for the new tool version, with no screen open. | started: the run is queued without a card; if the new patterns drop more files, the next build raises the request. |
| A language whose scope is held. | It is in use, counts as prepared for the flag, and a build asks for approval. |
| A language whose inspection names no directory. | Not in use; a build's request answers not-needed. |
| Settling drops no file. | No apply call; the outcome is nothing-to-approve. |
| Waiting files, some of them undone. | Only those not undone are approved; the request and the outcome say how many were left out; the build keeps failing until they are approved in Review settings. |
| Every waiting file was undone. | No request; the error says to approve them in Review settings. |
| The run itself generates patterns that drop more files than before, after an approval. | They are approved with the rest and listed in the outcome, where they can be undone. |
| A second build while the request is pending, or while the set-up it started or approved is waiting or running. | No second request or job; the message says approval is waiting, or the set-up is waiting its turn or running. |
| A build while a Generate again for that language is waiting or running. | in-progress; nothing more is queued. |
| A person asks for Generate again while a set-up is running. | It waits in the queue, shown as waiting, and gets its own time limit when its turn begins. |
| A job waits behind another repository's long run. | Its own time limit starts only when its turn begins. |
| Approval arrives while the registration's own run for that repository is still going. | The follow-up is queued behind it, then runs for the language. |
| Two repositories, or two languages, need approval at once. | One request each, answered separately; their set-ups run one after the other. |
| VS Code and the terminal UI are both open. | Both show the request; the first answer wins and both receive the outcome. |
| A person has tool approval set to automatic. | The language set-up still asks. |
| An older VS Code extension or terminal UI. | It shows the request in its usual form with the daemon's reason, can answer it, and shows no outcome. |
| JetBrains only. | No screen is connected; parked for now. |
| A run for one language on a repository with no flag that uses two. | No flag is written; the next start prepares the rest. |
| A repository that uses no known language. | The run completes and writes the flag. |
| A flag higher than the registry's highest number, after a downgrade. | Not needed; the flag is not lowered. |
| Many repositories without a flag at start. | One at a time, model calls one at a time; boot-ready is not delayed and a build's or person's job takes a turn between repositories. |
| A registration of a repository with a current flag. | The run checks, settles nothing and no model call is made. |
| A daemon with worker threads off. | The approval port is the broker itself, the queue and methods are served by the one runtime and neither registration nor the build waits. |

**Invariants to preserve**

- A bootstrap run approves nothing and never changes the tooling permission; an approval is made only after a person's answer, never by an MCP tool. [[c6]]
- An approval a person undid is not given again by this flow. [[c77]]
- An approval belongs to the registered repository and the language, and records the files accepted. [[c76]]
- Registration succeeds whether or not the bootstrap can start or finish, and the settings entry is written only by the daemon through the serialised writer that keeps unknown keys. [[c101]]
- Only the queue's time limit and a daemon stop end a set-up job; a job that ends either way writes no flag and sends no further model call. [[c130]]
- A language stopped after three failures in a row is not set up again at daemon start, by a build or on a set-up approval. [[c131]]
- A run cut off by its time limit counts against the language being set up; a daemon stop counts nothing. [[c132]]
- A failure caused only by a model that cannot be reached changes no count. [[c141]]
- A stopped language raises no approval request. [[c142]]
- Set-up runs and Generate again take turns in one queue, so their model calls never overlap. [[c143]]
- A build never waits for a set-up run. [[c144]]
- While REVIEW_ENABLED is false nothing is prepared at registration or daemon start, and a build's set-up still works. [[c146]]
- There is one approval broker for the daemon; a worker reaches it only through its channel, and a failed channel never counts as an approval. [[c116]]

## 7. Test strategy

**Test framework:** `node:test with node:assert/strict, run through the test coordinator and tsx; terminal UI tests beside the existing ones; the VS Code chat tests beside the existing ones in vscode-plugin/src/chat/__tests__; live tests gated by INSRC_LIVE_TESTS=1`

**Test levels**

- **unit** — The decision, the run and the request over stand-in gatherer, store, registry, writer, queue, approval port, settings handlers and flag value.
  - Subjects: `in use: a language with a held or unavailable scope and no claimed project is in use; one with a claimed project is in use; one whose inspection names no directory is not`, `check: no flag, current flag, newer language in use (also one that claims nothing), newer language not in use, flag above the registry, malformed flag, unreadable file or record`, `check with the build-time option: stopped, never set up (no record, and a record with only failures), waiting files not undone, every waiting file undone, no patterns for the tool version, set up`, `run: a new repository with nothing stored settles every language with a scope; a held language counts as prepared and an unavailable one does not; completed, partial, already-running, flag written last and only when no language in use is left needing a bootstrap, no write for a removed repository, never calls apply for approvals, never changes the tooling permission`, `failures: 'failed' is recorded with the reason and bootstrapVersion for a failed, could-not-run or unavailable language; 'succeeded' only when failures are stored; a refused write does not change the run's answer`, `unreachable model: scopes all marked modelUnreachable record nothing and leave an existing count as it was; a mix with an unmarked unavailable scope counts once; repeated runs never stop the language; a time-out while the model call waits still counts`, `stopped: three failures at the current version are left alone with no model call, two are not, three at an older version are not; a run asked only for stopped languages answers stopped; one stopped language keeps the flag unwritten while the others are settled`, `time limit: a job's abort records the language being set up as failed and no other; an abort during the first check records nothing; no caller can end a set-up job`, `REVIEW_ENABLED: with the value false, security.bootstrap.run answers not-enabled and neither gathers, queues nor writes; requestApproval, its queued runs and the approval follow-up behave the same with either value`, `requestApproval: returns without waiting for a queued job; one request per repository and language; each of requested, already-pending, started, in-progress, stopped, no-client, only-undone, not-needed and unreadable with its message; started only for a language set up before with nothing waiting; a record with failures and no version raises a request; in-progress while a set-up or a Generate again is waiting or running; a stopped language raises and queues nothing`, `requestApproval: the started message carries why the last attempt did not finish`, `the request expires after the configured wait, and the default applies for a missing, unreadable or out-of-range setting`, `after approve: run, then get, then apply with exactly the pending files without undoneAt; outcome approved, nothing-to-approve or failed`, `after decline, time-out or no-client, or a run that does not complete, nothing is approved; decline and time-out record no failure`, `the request is raised even when tool approval is set to automatic`
  - Fixtures: `a fake registry with chosen bootstrapVersion numbers`, `a fake gatherer with scripted scopes, including ones marked modelUnreachable, and claimed projects, that can stay pending until aborted`, `a fake queue that records jobs and can abort one`, `a fake approval port`, `a recording store, settings handler and writer`, `the shared review-settings fixture`
- **unit** — The approval port on a worker and on the main thread.
  - Subjects: `approval-hub: the subscribed question answers true and false with and without a subscriber; an announced frame reaches every subscriber; a failed channel answers not connected and announce drops with a log`, `approval-hub: the existing ask and cancel behaviour is unchanged`
  - Fixtures: `a pair of message ports`, `the real broker`
- **integration** — The real broker, queue, settler, settings writer, review store, router and method table.
  - Subjects: `repo.add returns as usual while the hand-off is pending, refused or failing`, `remove then add keeps the flag; a flat write keeps the flag and unknown keys`, `the generic settings call refuses the flag`, `three failing runs over the real review store stop a language that had no record before, and a release's higher bootstrapVersion starts it again`, `approve-patterns and a finished Generate again clear the count so the next run sets the language up`, `the real gatherer and settler with a model that refuses connections mark the scopes modelUnreachable and no count is written`, `the real queue: a set-up run and a Generate again from two different sessions take turns, the second shows as waiting, and their model calls never overlap`, `the real queue: the configured minutes apply to both kinds of job and count from the job's turn, and the real settler ends when the signal is aborted`, `the boot pass over several repositories, one at a time, with another job taking a turn between two of them`, `the security.bootstrap and repo.reviewSettings methods are all served on the shared-state thread with worker threads on; the security.bootstrap ones answer unknown method on the socket, are not MCP tools and refuse an unregistered path and an unknown language`, `with worker threads on, a request raised for an agent session reaches a subscriber on the main thread, is answered by it and the outcome comes back to it`, `the agent session's worker being released does not stop a pending request or its follow-up`, `the real gatherer in stored-only mode over a repository with nothing stored reports every language in use through its scopes`, `the two time settings are in the settings catalog with their defaults`
  - Fixtures: `a temporary registry and settings file`, `a router with real worker threads and two client identities`, `a stand-in language unit`, `a stand-in model provider that can be held mid-call`, `a model provider pointed at a closed port`
- **unit** — The two screens.
  - Subjects: `VS Code: a request with languageSetup becomes a chat card when a panel is open and a notification when none is; nothing in an agent's tool result makes a card`, `VS Code: Approve sends approval.answer once; the outcome lists every approved file and the number left out; Undo asks for confirmation and sends exactly the listed files; there is no cancel button; the card never joins the agent permission queue and starts no agent turn`, `terminal UI: the prompt shows language, repository, reason, undone count and time left; y and n answer; the outcome replaces the status line; no key cancels a set-up`, `both: a failed or declined outcome says so, and hostile paths and names are drawn as text with hidden characters made visible`, `the shared stream reader passes the outcome frame on and still ignores unknown frames`
  - Fixtures: `stand-in daemon gateway recording calls`, `recorded gate frames`
- **contract** — Shapes shared with s1, s3, s6, s11 and the clients.
  - Subjects: `every shipped unit has a non-negative integer bootstrapVersion`, `the settler sets modelUnreachable for a refused connection, a missing model and an errored request, and not for an answer that fails the checks`, `ApprovalRequest.languageSetup and the outcome frame are the same types in the daemon, the terminal UI and the extension`, `each requestApproval message that Story s11 shows names what the person has to do`, `the requestApproval statuses match the port Story s11 declares`, `the queue Review settings uses and the queue this Story uses are the same object`, `REVIEW_ENABLED is one constant with one definition, false as shipped`, `the stopped threshold is the one Review settings uses to show 'set-up failed, not retrying'`
  - Fixtures: `the shipped registry`
- **live** — A real bootstrap with a local model.
  - Subjects: `with the flag value on, registering a small repository starts a bootstrap and the flag appears only at the end`, `a restart in the middle leaves no flag and no failure and the next start finishes it`, `approving a request from the terminal UI for a repository with dropped files approves them and Review settings can take them back`
  - Fixtures: `INSRC_LIVE_TESTS=1`, `a running Ollama`, `a small temporary repository`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `repo.add returns as usual while the hand-off is pending, refused or failing`, `run: a new repository with nothing stored settles every language with a scope`, `REVIEW_ENABLED: with the value false, security.bootstrap.run answers not-enabled` |
| `ac2` | `run: the flag is written last and only when no language in use is left needing a bootstrap` |
| `ac3` | `run: partial and timed-out runs leave the flag unset`, `stopped: three failures at the current version are left alone`, `unreachable model: repeated runs never stop the language`, `live: a restart in the middle leaves no flag and no failure and the next start finishes it` |
| `ac4` | `run with no languages checks first and settles nothing for a current flag`, `remove then add keeps the flag` |
| `ac5` | `check: a newer language in use is needed even when it claims nothing, a newer one not in use is not`, `the boot pass runs for a repository with no flag or an older one` |
| `ac6` | `check: an unreadable file or malformed flag answers unreadable and writes nothing` |
| `ac7` | `the generic settings call refuses the flag`, `the two security.bootstrap methods answer unknown method on the socket and are not MCP tools` |
| `ac8` | `run: a second run for one repository answers already-running`, `requestApproval: in-progress while a set-up or a Generate again is waiting or running`, `the real queue: a set-up run and a Generate again from two different sessions take turns` |
| `ac9` | `run: never calls apply for approvals and never changes the tooling permission`, `after approve: apply is sent exactly the pending files without undoneAt` |
| `ac10` | `time limit: a job's abort records the language being set up as failed`, `no caller can end a set-up job`, `the real queue: their model calls never overlap`, `the real queue: the configured minutes apply to both kinds of job` |
| `ac11` | `approve-patterns and a finished Generate again clear the count so the next run sets the language up`, `review-settings-rpc.test.ts of the sixth design: regenerate runs the settler in regenerate mode and changes no other setting` |
| `ac12` | `a flat write keeps the flag and unknown keys` |

## 8. Migration

**State before:** repo.add registers a repository, queues indexing, optionally injects steering and registers MCP clients, applies build defaults and returns; nothing prepares security data, and repo.remove leaves the repository's settings entry in place. The boot sequence ends its background passes after step 5c. The daemon has one approval exchange on its main thread, for tool calls, that the terminal UI shows as a prompt and VS Code as a notification; a request waits until its own expiresAt. No REVIEW_ENABLED flag exists (analyze bundle on registration and on the approval wait). The sixth design, not yet built, has a queue for Generate again only, without a time limit (analyze bundle on Generate again).

**State after:** Set-up runs and Generate again take turns in one queue with one time limit. A build that needs a language asks once and never waits: the daemon asks the person where an approval is needed, or starts the set-up itself where it is not. With REVIEW_ENABLED on, registration and daemon start also prepare repositories in the background and record a version number; with it off, as shipped, they do nothing. Nothing is approved without a person's answer. A language that fails three times in a row, not counting an unreachable model, is left until the person acts.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add bootstrapVersion to every shipped language unit, starting at 1. — ↩ rollbackable _(needs: `AMD-ceb5eb0d010941f0-11 approved and s1 built`)_
2. Confirm that the sixth Story built the queue with its time limit and waiting state, REVIEW_ENABLED, the time-limit setting, and its methods on the shared-state thread; add the approval-wait setting. — ↩ rollbackable _(needs: `s6's design revised for decisions 85, 90, 92 and 97, and built`)_
3. Add the delegate's check and run over that queue, with the failure counting, with their tests and no caller. — ↩ rollbackable _(needs: `s3 and s4 built, s3 setting modelUnreachable`, `AMD-ceb5eb0d010941f0-18 and AMD-ceb5eb0d010941f0-26 approved`, `s1's writer creates a language's record on a failed set-up`)_
4. Add the two security.bootstrap methods to the in-daemon-only set served on the shared-state thread, with their audit entries; run answers not-enabled while REVIEW_ENABLED is false. — ↩ rollbackable
5. Send the run from repo.add without waiting, and add the boot pass after step 5c. Neither does anything until a release turns REVIEW_ENABLED on; the first start after that prepares every registered repository once, one at a time, and approves nothing. — ↩ rollbackable
6. Add the approval port with its two hub operations and the broker's subscribed question and frame send, then the languageSetup request field, the outcome frame and requestApproval with its follow-up. — ↩ rollbackable _(needs: `The approval-exchange fix 276a059d is in the running daemon`, `AMD-ceb5eb0d010941f0-14 and -16 approved`)_
7. Add the set-up card to VS Code and the set-up prompt and result line to the terminal UI. — ↩ rollbackable
8. Hand requestApproval, its messages and statuses to Story s11, whose build gate calls nothing else. — ↩ rollbackable _(needs: `s11 design checked against these statuses and approved`)_

**Backward compat:** The registration result is unchanged. The flag is an unknown key to an older daemon, which keeps it. The new scope field is optional, so a settler that does not set it has every unavailable scope counted. The new request field is optional and the outcome frame is ignored by clients that do not know it, so an older extension or terminal UI can still answer and only misses the result. A newer client on an older daemon receives no set-up request. Tool approval requests, their five-minute wait and the existing hub operations are unchanged. The Review settings methods keep their names and shapes; they move to the shared-state thread before they have ever shipped.

## 9. Alternatives considered

### 9.1 a1: Set-up runs go on the sixth design's queue; the build only asks — **CHOSEN**

One queue with one time limit for set-up and Generate again, a build call that starts what it needs and returns, and one flag checked where set-up is triggered without a person or a build.

The delegate of revision 7 is kept, but its runs are put on the queue the sixth Story already has for Generate again, and that queue applies review.bootstrap.timeoutMinutes to every run from the start of its turn. The build gate calls requestApproval only: it either raises the approval request or, when no approval is needed, starts the set-up run itself, and returns at once either way. REVIEW_ENABLED is a constant in one shared module; repo.add and the boot pass start nothing while it is false, and requestApproval is unaffected.

### 9.2 a2: This Story owns the queue and Generate again calls into it

As a1, but the delegate has the queue and the sixth Story's regenerate method sends its run to the delegate.

The delegate owns the queue and time limit and gains a regenerate operation; repo.reviewSettings.regenerate calls it. The build call and the flag are as in a1.

**Rejected because:** It moves finished work: the sixth Story's Generate again, run state and screen would be rebuilt around a Story built after it.

### 9.3 a3: Two queues and one lock on model calls

Each Story keeps its own queue and a shared lock makes model calls take turns.

The delegate keeps its own queue and the sixth Story its own; a lock around the pattern model makes calls take turns, and each queue applies its own time limit. The build call and the flag are as in a1.

**Rejected because:** It contradicts decision 85: two queues let two runs interleave, a waiting run could not be shown as waiting, and one run's time limit would count the other's model calls.

## 10. UX

- [UX mock](./ux-mock.html)

## 11. References

- **[[c6]]** `doc` `docs/standalone/complete-language-coverage-across-reviews-E20261202ce5d9546/SPEC.md` — "Unsupported ecosystems or unresolved coverage gaps stop the review."
- **[[c76]]** `doc` `docs/plans/language-coverage-decisions.md:288` — "**Approvals are per repository and language**"
- **[[c77]]** `doc` `docs/plans/language-coverage-decisions.md:298` — "**An undone approval is not given again by the card**"
- **[[c101]]** `code` `src/daemon/handler-runtime.ts:360` — "'repo.add': async (params) => {"
- **[[c102]]** `code` `src/daemon/handler-runtime.ts:430` — "'repo.remove': async (params) => {"
- **[[c103]]** `code` `src/workflow/config/repo-config-store.ts:224` — "export function writeRepoEntryKeys("
- **[[c104]]** `code` `src/workflow/config/repo-config-store.ts:109` — "export function readRepoEntry(repoPath: string, configPath: string = repoConfigPath()): ReadResult {"
- **[[c105]]** `code` `src/config/repo-fields.ts:175` — "export function validateRepoSetting(key: string, value: unknown, table: readonly RepoFieldDef[] = REPO_TRACKER_FIELDS): RepoSettingCheck {"
- **[[c107]]** `code` `src/daemon/threads/session-routing.ts:46` — "services.onRoute(r => router.request(r.cls, r.method, r.params, { underHold: r.underHold, shared: r.shared }));"
- **[[c108]]** `code` `src/daemon/main.ts:429` — "void runSchemaMigrations({ registeredRepos: async () => (await listRepos(db)).map(r => r.path) })"
- **[[c112]]** `code` `vscode-plugin/src/chat/render-registry.ts:709` — "register('approval',function(vm){"
- **[[c114]]** `doc` `docs/plans/language-coverage-decisions.md:307` — "**One approval flow, raised by the daemon**"
- **[[c115]]** `doc` `docs/plans/language-coverage-decisions.md:304` — "**JetBrains is parked**"
- **[[c116]]** `code` `src/daemon/approval.ts:48` — "const rpc = createApprovalRpc(approvalBroker);"
- **[[c117]]** `code` `src/daemon/approval-broker.ts:52` — "ask(request: ApprovalRequest, signal?: AbortSignal): Promise<ApprovalAnswer | ApprovalDenial> {"
- **[[c118]]** `code` `src/daemon/threads/method-class.ts:346` — "const SHARED_STATE_FAMILIES = ['chat.', 'todos.', 'understanding.', 'models.'] as const;"
- **[[c119]]** `code` `src/shared/approval-stream.ts:42` — "else if (frame.type === 'cancel') opts.onCancel(frame.requestId);"
- **[[c120]]** `code` `src/daemon/threads/approval-hub.ts:37` — "export function hubApprovalGate(hub: Pick<HubClient, 'request' | 'send'>): ApprovalGate {"
- **[[c121]]** `code` `src/daemon/threads/method-class.ts:375` — "export const IN_DAEMON_SHARED_METHODS: ReadonlySet<string> = new Set(['chat.dropSession']);"
- **[[c122]]** `doc` `docs/epics/language-owned-coverage-foundation-reviews-E20261205ceb5eb0d/S003/LLD.md:76` — "One settled scope per directory the language's inspection named"
- **[[c130]]** `doc` `docs/plans/language-coverage-decisions.md:328` — "**The security bootstrap has no cancel control**"
- **[[c131]]** `doc` `docs/plans/language-coverage-decisions.md:330` — "**A language that fails three bootstraps in a row is no longer retried automatically**"
- **[[c132]]** `doc` `docs/plans/language-coverage-decisions.md:348` — "**A set-up run cut off by its time limit counts as a failure**"
- **[[c133]]** `doc` `docs/plans/language-coverage-decisions.md:329` — "**The security bootstrap's time limit is 60 minutes**"
- **[[c134]]** `doc` `docs/plans/language-coverage-decisions.md:331` — "**A set-up approval request waits five minutes, as a daemon setting**"
- **[[c135]]** `doc` `docs/plans/language-coverage-decisions.md:336` — "**"Generate again" is how a failed set-up is retried by hand**"
- **[[c136]]** `code` `src/daemon/tools/approval-policy.ts:121` — "expiresAt: new Date((opts.now ?? Date.now()) + APPROVAL_WAIT_MS).toISOString(),"
- **[[c137]]** `code` `src/config/config-catalog.ts:119` — "{ path: 'review.maxJsonBytes', type: 'number', default: DEFAULT_REVIEW_JSON_BYTES"
- **[[c140]]** `doc` `docs/plans/language-coverage-decisions.md:325` — "**No socket-level check on the Review settings methods**"
- **[[c141]]** `doc` `docs/plans/language-coverage-decisions.md:352` — "**A set-up failure caused by a model that cannot be reached is not counted**"
- **[[c142]]** `doc` `docs/plans/language-coverage-decisions.md:358` — "**A build shows no approval card for a language that has stopped retrying**"
- **[[c143]]** `doc` `docs/plans/language-coverage-decisions.md:400` — "**"Generate again" waits in the same one-at-a-time queue as set-up runs**"
- **[[c144]]** `doc` `docs/plans/language-coverage-decisions.md:405` — "**A build does not wait for a language set-up**"
- **[[c145]]** `doc` `docs/plans/language-coverage-decisions.md:430` — "**One flag, `REVIEW_ENABLED`, keeps the security review parts dormant**"
- **[[c146]]** `doc` `docs/plans/language-coverage-decisions.md:437` — "**The build gate can run a language set-up while `REVIEW_ENABLED` is false**"
- **[[c147]]** `doc` `docs/plans/language-coverage-decisions.md:467` — "**A Generate again run has the same time limit as a set-up run**"
- **[[c148]]** `doc` `docs/plans/language-coverage-decisions.md:485` — "**The set-up request does not say "for security checks"**"

## 12. Open questions

- The one queue, its time limit and waiting state, REVIEW_ENABLED and the thread the Review settings methods are served on belong to the sixth Story, whose design must be revised for decisions 85, 90, 92 and 97. As it stands its repo.reviewSettings methods are session-class, so with worker threads on they are served by any session worker and its queue would not be one queue for the daemon.
- A language whose tool inspection fails gets one unavailable scope for the root whether or not the repository uses it, so it counts as in use and as failed, and is stopped after three runs. The pattern settler would need to say 'could not tell' for it to be otherwise.
- AMD-ceb5eb0d010941f0-18 (sc4 failure count) and AMD-ceb5eb0d010941f0-26 (sc6 modelUnreachable) must be approved before building; -9 and -10 are earlier duplicates and must not be approved.
- Story s11's design must call requestApproval and nothing else, and handle requested, already-pending, started, in-progress, stopped, no-client, only-undone, not-needed and unreadable.
- A build behind other repositories' jobs can be told to try again several times, for up to the time limit of each job ahead of it.
- The person sees the files the new patterns drop only after approving, and can undo; the user accepted this on 2026-12-07. DEF constraint k28 still words it the other way.
- ac10 says the person can cancel; there is no cancel control (decision 63), so it needs a definition amendment or a note. Review settings shows a failure only after the third; the first two are in the daemon log.
- ac11 says the bootstrap runs again when a person regenerates in Review settings. Generate again regenerates through the settler, clears the failure count and leaves the flag as it is (decision 71); the criterion's wording should follow.
- DEF: s12 ac2 and ac5 still describe the flag as a state record with a digest, ac3 does not mention the three-failure limit, no criterion covers the approval request, a daemon start that finds no flag or REVIEW_ENABLED, and JetBrains is parked; fix when the DEF is next revised.
- HLD back-flow: the s6 boundary says Review settings is the only way a person records an approval and names both IDE clients, while the set-up request is a second route through the same handlers; the s12 boundary lacks its dependencies on sc1, sc5, sc6 and sc7 and on the sixth Story's queue; the s11 boundary lacks its dependency on s12.
- Gathering, settling and the Review settings methods, including the not-source preview that walks the repository, run on the shared-state thread, which also serves chat. A large repository could slow chat; measure it during the build.
- A repository that uses no known language gets the flag at once; a language added later is found only at build time.
- REVIEW_ENABLED is read here as decision 90 records it: one constant, off as shipped, not a setting.
