<!-- insrc:artifact LLD-ceb5eb0d010941f0-s6 -->

# LLD: STORY-ceb5eb0d010941f0-s6 — Fail the review when coverage is missing

## Summary

**Epic:** `language-owned-coverage-foundation-reviews`
**HLD base run:** `wf-1796474811055-9c4l91`
**HLD effective hash:** `f5839fc48dbc...`
**Tracker:** [insors-ai/insrc#538](https://github.com/insors-ai/insrc/issues/538)

This Story builds the one rule that decides whether a review may complete: a pure evaluator that turns a coverage ledger into either 'complete', listing every declared limit, or 'stopped', naming each missing item with its location, what is missing and what would resolve it. It also builds the Review settings screen in the VS Code and JetBrains clients, where a person sees permission, registry mirrors, private name patterns, approved not-source patterns and patterns waiting for approval together, changes them, previews the files a pattern covers, asks for patterns to be generated again and approves held patterns. The screen is built once in the daemon behind four IPC-only methods, so both clients show the same words and the same checks, and no agent-facing tool can write a permission or an approval.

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

**Rollout phase:** Phase D: report, failure and settings surface
**Owns:** `sc9` (Stop decision)
**Consumes:** `sc1` (Language unit and handlers), `sc2` (Coverage ledger vocabulary), `sc4` (Per-repository review settings), `sc5` (Tooling permission gate), `sc6` (Pattern settlement), `sc8` (Coverage report)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Reworking the existing module and its draft test units to the handler contract, including removal of the shared marker catalogue and any shared file-name rule; the description schema and its checker; the registry's refusal messages; the shipped list of units; the schema-version rule; the semver, Go module and custom orderings; how the review settings record is stored under the repository's own entry in the daemon's settings file, validated on read and written on the existing serialised writer queue with a new typed writer beside the flat key writer. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: The private copy tooling runs in and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms and how each platform is proven on a real machine before it is recorded, cancellation and the guidance for enabling permission. — owns `sc5`
- `s3`: Running machine tools from outside the repository and reading pinned versions; the model service behind PatternModel and which model role it uses; the check that each generated pattern is a valid, bounded pattern; the comparison of default and generated matches and the hold; when new patterns are generated; and the trial of generation against a real model that must succeed before generated patterns are relied on, with the design reworked if it fails. — owns `sc6`
- `s4`: How the walk visits a root; how the .gitignore and committed-file rules, the source-control folders, the per-project never-entered folders and the link rules are applied and recorded; how projects found only by generated patterns are settled before they are checked; how approved not-source patterns are matched; how a handler is guarded, bounded in time, abandoned and cancelled. — owns `sc7`
- `s5`: The rules that put each entry under exactly one heading, heading wording, the per-host tally, the naming of skipped content and generated patterns, the all-covered line, the rendered text and its escaping. — owns `sc8`
- `s7`: The advisory service and batching, the source-to-outcome rules including private name patterns and how an undeclared registry is explained, matching a version against a range with the language's comparer, retry, timeout and cancellation. — owns `sc10`
- `s8`: How the commit's objects are written without a checkout; how links, submodules and large-file pointers are materialised or recorded as unavailable; how named files are checked and copied; how left-out content is listed; where the folder lives and how abandoned ones are removed; keeping the registered repository's path on the copy so that repository's settings apply; keeping the freshness pause for named files; the translation of the analyze tools' paths and the confirmation of findings against the snapshot's files. — owns `sc11`
- `s9`: The order of the audit; how each advisory outcome and each left-out path becomes a ledger entry; changing the review rounds and report to run on the snapshot and take a complete audit; the failed answer and the record kept in the repository; cancellation through the step; and removing the handler's call to the previous collector, with no flag. The previous collector stays in the repository unused by the review. — owns `sc12`
- `s10`: The case list and example layout with its required cases, how a missing tool, model or service makes a case skipped, the rule that completeness needs every case passed, the check that no credential reaches a generation prompt, the stand-in advisory transport and the report language epics attach to their approvals. — owns `sc13`
- `s11`: Switching the build gate, package tool and analyzer to the registry after TypeScript support is fully built: asking the tool's version in the repository and using that version's listed commands, running each language's typecheck and tests where languages share a folder, per-language command settings that override them, keeping explicitly set commands, the package tool's error for an unsupported language, the analyzer's unknown test status, and the tests that pin today's behaviour until the switch.

## 2. Contract details

**Surface level:** public

### 2.1 `StopEvaluatorFactory.create`

```typescript
create(): StopEvaluator
```

**Returns:** `StopEvaluator` — An evaluator that holds no state.

**Postconditions:**
- Never throws.
- Two evaluators given the same ledger give equal decisions.
- The evaluator reads no clock, file, network, setting or model; it is not given any, and nothing in the file that holds it can reach them.

### 2.2 `StopEvaluator.evaluate`

```typescript
evaluate(ledger: CoverageLedger): CoverageDecision
```

**Parameters:**
- `ledger: CoverageLedger` — The coverage ledger of one audit, as the gatherer and the audit runner built it.

**Returns:** `CoverageDecision` — { kind: 'complete', limits } when no entry is in a failing state; otherwise { kind: 'stopped', stops } with one StopReason for every entry in the state unaccounted, held, unavailable, refused or failed.

**Errors:**
- `CoverageLedgerError` when The entries are not a list, an entry is not an object, an entry's state is none of the nine sc2 states, a failing-state entry has the cause 'declared-limit' or a cause outside sc2, a not-checked entry has a cause other than 'declared-limit', or the ledger holds no entry at all. The error names the position and what it found; nothing is dropped, relabelled or defaulted.

**Preconditions:**
- The ledger is the complete result of an audit; a partial ledger is the caller's error.

**Postconditions:**
- Each entry in a failing state gives exactly one StopReason, in the order of the ledger sorted by path, then subject, then language id with none first (UTF-16 order, as the reporter orders them); none is merged with another.
- A StopReason carries the entry's cause, subject and path, a fixed 'missing' sentence for the cause followed by the entry's own detail, the entry's own toResolve text (or, when that is blank, a fixed sentence built from the remedies), and the remedies fixed for that cause.
- A held entry that carries a heldToolVersionKey gets an approve-patterns remedy naming its language and that key. An unaccounted entry with the cause patterns-held and a language id gets the same remedy from the held entry of that language whose folder is the longest folder containing the entry's path; an entry with no such held entry gets no approve-patterns remedy.
- Every not-checked entry is a limit, listed in the same order; skipped, in-repository and audited entries are neither a limit nor a stop.
- The decision is 'complete' exactly when there is no StopReason, and no setting, flag or argument changes that.
- The ledger is not changed and the text of a StopReason is not escaped; whoever shows it passes it through the reporter's plainText.

### 2.3 `repo.reviewSettings.get`

```typescript
(params: { repo: string }) => Promise<{ ok: true; screen: ReviewSettingsScreen } | RpcRefusal>
```

**Parameters:**
- `repo: string` — The absolute path of a registered repository.

**Returns:** `{ ok: true; screen: ReviewSettingsScreen } | RpcRefusal` — The one screen model: the readable settings with their headings and the pending approvals, or the unreadable detail. A refusal is { ok: false, error: { code, message } }.

**Errors:**
- `repo-not-registered` when The path is not a registered repository.
- `invalid-request` when The parameters are not an object holding a string repo.

**Preconditions:**
- Called over the daemon's IPC from an IDE client; no MCP tool exposes it.

**Postconditions:**
- Changes nothing.
- Pending approvals are exactly the stored pattern versions whose state is held, each with its generatedAt, groups and left-over files.
- A record the strict reader refuses is returned as { kind: 'unreadable', detail }, never as an empty record.

### 2.4 `repo.reviewSettings.apply`

```typescript
(params: { repo: string; change: ScreenChange }) => Promise<{ ok: true; screen: ReviewSettingsScreen } | RpcRefusal>
```

**Parameters:**
- `repo: string` — The absolute path of a registered repository.
- `change: ScreenChange` — One change a person makes: set-tooling-permission, set-provenance, set-not-source (patterns with an optional reason; the daemon stamps the time) or approve-patterns (language, tool version key and shownGeneratedAt).

**Returns:** `{ ok: true; screen: ReviewSettingsScreen } | RpcRefusal` — The screen as it is after the change.

**Errors:**
- `repo-not-registered` when The path is not a registered repository.
- `invalid-request` when The change is not one of the four kinds, or a field has the wrong type; this includes put-patterns, which only the pattern settler writes.
- `setting-unreadable` when The stored record cannot be read; nothing is written.
- `refused` when The writer refused the change (for example an empty or '!'-leading pattern, or an approval whose shownGeneratedAt is not the stored generatedAt); the message is the writer's detail, which names the pattern or version.

**Preconditions:**
- Called over the daemon's IPC from an IDE client; no MCP tool exposes it.

**Postconditions:**
- The change is made only through ReviewSettingsStore.apply, so the typed writer's checks apply to it.
- For set-not-source a pattern already stored keeps its approvedAt; a new one is stamped with the daemon's clock.
- A refused change leaves the stored record as it was.

### 2.5 `repo.reviewSettings.previewNotSource`

```typescript
(params: { repo: string; pattern: string }) => Promise<{ ok: true; preview: PatternPreview } | RpcRefusal>
```

**Parameters:**
- `repo: string` — The absolute path of a registered repository.
- `pattern: string` — A candidate gitignore-style not-source pattern, not yet saved.

**Returns:** `{ ok: true; preview: PatternPreview } | RpcRefusal` — Whether the pattern is acceptable and, when it is, the files the review would skip because of it.

**Errors:**
- `repo-not-registered` when The path is not a registered repository.
- `invalid-request` when The parameters are not an object holding a string repo and a string pattern.
- `preview-failed` when The gatherer rejected; the message carries its reason.

**Preconditions:**
- Called over the daemon's IPC from an IDE client; no MCP tool exposes it.

**Postconditions:**
- Writes nothing, including settings.
- A pattern that is empty or only blanks or starts with '!' gives { valid: false } with the same reason words as the writer's refusal; no walk is made.
- Otherwise the files are those the real gatherer marks 'approved-not-source' when the candidate is the only approved pattern, run over the repository with its .gitignore rules, stored patterns only and no graphs; files a language claims are therefore not listed, as in the review.
- At most 200 file paths are returned with the total, and the preview says when the walk was incomplete.

### 2.6 `repo.reviewSettings.regenerate`

```typescript
(params: { repo: string; languageId: string }) => Promise<{ ok: true; scopes: readonly RegenerateScope[]; screen: ReviewSettingsScreen } | RpcRefusal>
```

**Parameters:**
- `repo: string` — The absolute path of a registered repository.
- `languageId: string` — The registered language whose patterns are to be generated again.

**Returns:** `{ ok: true; scopes; screen } | RpcRefusal` — What the settler decided for each scope of that language, and the screen after it.

**Errors:**
- `repo-not-registered` when The path is not a registered repository.
- `invalid-request` when The parameters are not an object holding a string repo and a string languageId.
- `unknown-language` when The registry holds no unit with that language id.
- `busy` when Another regeneration for the same repository is still running.
- `regenerate-failed` when The settler rejected; the message carries its reason.

**Preconditions:**
- Called over the daemon's IPC from an IDE client; no MCP tool exposes it.

**Postconditions:**
- Runs the settler in 'regenerate' mode, one regeneration per repository at a time, and calls no model in parallel.
- Writes only through the settler and the typed store; a version that now drops files is held and appears under pending approvals, never active.

### 2.7 `createReviewSettingsHandlers`

```typescript
(parts: ReviewSettingsServices) => Readonly<Record<'repo.reviewSettings.get' | 'repo.reviewSettings.apply' | 'repo.reviewSettings.previewNotSource' | 'repo.reviewSettings.regenerate', (params: unknown) => Promise<unknown>>>
```

**Parameters:**
- `parts: ReviewSettingsServices` — The settings store, language registry, pattern settler, gatherer factory, permission gate factory, the registration check and a clock.

**Returns:** `Readonly<Record<string, (params: unknown) => Promise<unknown>>>` — The four daemon handlers, ready to be registered with the other repository handlers.

**Preconditions:**
- The daemon builds the parts once and shares them with the audit runner.

**Postconditions:**
- Every handler validates its parameters at run time and never throws; a failure is the refusal envelope the repository settings handlers already use.
- No handler is registered as an MCP tool.

## 3. Data model changes

### 3.1 `StopRules (cause table)` — new

A fixed table inside stop-evaluator.ts: for each of the fifteen failing causes, the 'missing' sentence and the ordered remedies (change-setting naming tooling-permission, provenance or not-source; approve-patterns; change-repository; needs-language-support; retry). It is code, not a setting, so nothing weakens it.

```
file-unaccounted: not-source setting, needs-language-support, change-repository; language-not-supported: needs-language-support; unit-failed: retry, needs-language-support; walk-incomplete: retry, change-repository; link-not-followed: change-repository; patterns-held: approve-patterns; patterns-unavailable: retry; graph-not-established: retry, change-repository; tooling-refused: tooling-permission setting, retry; format-not-readable: needs-language-support, change-repository; lockfile-unread: change-repository, retry; lockfile-not-in-scope: change-repository, retry; version-uncomparable: needs-language-support; advisory-unavailable: retry; settings-unreadable: retry
```

**Call sites:**
- `src/workflow/language-coverage/coverage.ts`

### 3.2 `CoverageEntry (sc2) held variant` — field-add

One optional heldToolVersionKey on the entry the gatherer writes for a held scope, proposed as AMD for sc2. Readers that do not know it ignore it.

```
+ readonly heldToolVersionKey?: string   // on state 'held'
```

**Call sites:**
- `src/workflow/language-coverage/coverage.ts`
- `src/workflow/language-coverage/coverage-report.ts`

### 3.3 `ReviewSettingsScreen` — new

The one payload the screen shows: { kind: 'ready', repo, tooling: { allowed, provenPlatforms }, mirrors, privateNamePatterns, notSource (pattern, approvedAt, reason), pending (PendingApproval list), headings } or { kind: 'unreadable', detail }. The headings are fixed names owned here: Project tooling, Registry mirrors, Private name patterns, Not source, Pending pattern approvals.

```
type ReviewSettingsScreen = { kind: 'ready'; repo: string; tooling: { allowed: boolean; provenPlatforms: readonly ToolingPlatform[] }; mirrors: readonly MirrorDeclaration[]; privateNamePatterns: readonly string[]; notSource: readonly NotSourceApproval[]; pending: readonly PendingApproval[]; headings: ScreenHeadings } | { kind: 'unreadable'; detail: string }
```

**Call sites:**
- `src/daemon/repo-settings.ts`

### 3.4 `PendingApproval` — new

One held stored pattern version as a person sees it before approving: language, tool version key, generatedAt (the time the approval must echo as shownGeneratedAt), the generated groups and the left-over files each group would drop.

```
interface PendingApproval { readonly languageId: string; readonly toolVersionKey: string; readonly generatedAt: string; readonly groups: readonly GroupPatterns[]; readonly leftOver: readonly LeftOverFiles[] }
```

**Call sites:**
- `src/daemon/repo-settings.ts`

### 3.5 `ScreenChange` — new

The four changes a person can make. It has no put-patterns, and set-not-source carries no time because the daemon stamps it.

```
type ScreenChange = { kind: 'set-tooling-permission'; allow: boolean } | { kind: 'set-provenance'; provenance: ProvenanceSetting } | { kind: 'set-not-source'; patterns: readonly { pattern: string; reason?: string }[] } | { kind: 'approve-patterns'; languageId: string; toolVersionKey: string; shownGeneratedAt: string }
```

**Call sites:**
- `src/daemon/repo-settings.ts`

### 3.6 `PatternPreview and RegenerateScope` — new

PatternPreview is { valid: false, reason } or { valid: true, total, files (at most 200), truncated, incomplete, note } where note says when the pattern covers nothing; RegenerateScope is { directory, status, detail } copied from the settler's SettledScope.

```
type PatternPreview = { valid: false; reason: string } | { valid: true; total: number; files: readonly string[]; truncated: boolean; incomplete: boolean; note?: string }; interface RegenerateScope { readonly directory: string; readonly status: 'ready' | 'held' | 'unavailable'; readonly detail?: string }
```

**Call sites:**
- `src/daemon/repo-settings.ts`

### 3.7 `ReviewSettingsServices` — new

The parts the four handlers need, built once in the daemon: store, registry, settler, gatherer factory, permission gate factory, a registration check and a clock. Preview wraps the store in an in-memory overlay whose read returns the stored record with the candidate as the only not-source approval and whose apply always refuses.

```
interface ReviewSettingsServices { readonly settings: ReviewSettingsStore; readonly registry: LanguageRegistry; readonly settler: PatternSettler; readonly gatherers: GathererFactory; readonly gates: PermissionGateFactory; isRegistered(repo: string): boolean; now(): string }
```

**Call sites:**
- `src/daemon/handler-runtime.ts`
- `src/daemon/repo-settings.ts`

### 3.8 `Review settings contract fixture` — new

One JSON file of sample requests, successful payloads and refusals for the four methods, plus a list of not-source pattern cases (empty, blanks, leading '!', a leading '#', a folder, a glob) with the verdict each must get. The daemon, VS Code and JetBrains tests read the same file, as they do for the repo fields.

```
src/config/__tests__/fixtures/review-settings-screen.json
```

**Call sites:**
- `src/config/__tests__/fixtures/repo-fields-catalog.json`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/settings/RepoTrackerModel.kt`

### 3.9 `Daemon call audit entries` — field-add

Four new entries in the audit table: get and previewNotSource are read-only; apply and regenerate are daemon-store writes to the repository's own settings entry (regenerate also runs the settler and the sandbox), each naming repo as its repository parameter.

```
+ 'repo.reviewSettings.get' | 'repo.reviewSettings.apply' | 'repo.reviewSettings.previewNotSource' | 'repo.reviewSettings.regenerate'
```

**Call sites:**
- `src/daemon/repo-call-audit.ts`
- `src/daemon/handler-runtime.ts`

## 4. Diagrams

- [ER model](./er-model.html)
- [Sequence diagram](./sequence-diagram.html)

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc9` | implements | Implements StopEvaluator and its factory exactly as sketched, in one new pure file of the language-coverage module. Stop causes are every cause but 'declared-limit'; limits are the not-checked entries; the remedy kinds are the five the HLD lists. No setting reaches it. |
| `sc1` | consumes | Reads the registry's units to find the unit for a language id when regenerating and passes the unit and the repository to the settler; changes nothing. |
| `sc2` | consumes | Reads the nine states and the causes. One optional field, heldToolVersionKey on held entries, is proposed as an amendment to sc2 so the approve-patterns remedy can be exact. |
| `sc4` | consumes | Reads ReviewSettings and makes every change through ReviewSettingsStore.apply, including approve-patterns carrying shownGeneratedAt; it never sends put-patterns. The screen checks a candidate not-source pattern with the same two rules as the writer (non-empty, no leading '!') and a shared fixture keeps the two in step. |
| `sc5` | consumes | Reads provenPlatforms for the permission section and builds the gate for the registered repository as the tooling provider for regeneration. |
| `sc6` | consumes | Calls settle in 'regenerate' mode for one language and shows the held versions the settler stores; it never writes a pattern version itself. |
| `sc7` | consumes | The preview runs the real gatherer with an overlay settings store so the screen lists the files the review will skip. sc7 is not in this Story's declared dependencies, so this is proposed as an amendment that adds s6 as a consumer. |
| `sc8` | consumes | The screen's mirrors section uses the heading that the reporter's 'how to declare' sentence points to, and a test checks that the sentence names it; the evaluator's text is shown through the reporter's plainText. |

## 6. Error paths

**Error cases**

- **The ledger given to the evaluator is not a list of entries, an entry is not an object, an entry's state is outside the nine sc2 states, a failing-state entry carries the cause 'declared-limit' or a cause outside sc2, or a not-checked entry carries a cause other than 'declared-limit'.** (terminal)
  - Detection: evaluate checks the shape of the list, then each entry's state, then its cause against the fifteen failing causes, before it builds any StopReason.
  - Response: It raises a CoverageLedgerError naming the entry's position and what it found. It drops, relabels and defaults nothing, so no entry can leave the decision as 'complete' unread.
  - User impact: The audit runner (Story s9) turns the error into a failed review that says the coverage record was malformed; the review never completes on it.
- **The ledger holds no entry at all.** (terminal)
  - Detection: evaluate checks the entry count before the per-entry checks.
  - Response: It raises a CoverageLedgerError saying nothing was accounted for. A ledger with no entry would otherwise read as complete although no file, project or dependency was looked at; the reporter likewise never calls an empty ledger covered.
  - User impact: The review fails and says no coverage was recorded; the audit runner decides how an empty scope is reported.
- **A settings method is called with a path that is not a registered repository.** (recoverable)
  - Detection: Each handler asks the daemon's registration check before it reads or writes anything.
  - Response: It answers { ok: false, error: { code: 'repo-not-registered' } } and touches nothing.
  - User impact: The client shows that the repository is not registered with the daemon and offers nothing to edit.
- **A settings method receives parameters of the wrong shape: not an object, a repo or pattern or languageId that is not a string, or a change whose kind is not one of the four, including put-patterns.** (terminal)
  - Detection: Each handler validates its parameters at run time, because the caller is another process.
  - Response: It answers { ok: false, error: { code: 'invalid-request' } } naming the field; nothing is written.
  - User impact: A client bug shows as a plain error message rather than a changed setting.
- **The stored review record is unreadable.** (recoverable)
  - Detection: ReviewSettingsStore.read returns { unreadable: true, detail }.
  - Response: get returns { kind: 'unreadable', detail } with no editable values; apply and regenerate answer 'setting-unreadable' and write nothing, so a broken record is never overwritten by a guess.
  - User impact: The screen shows the detail and that the review will fail until the record is repaired; every editing control is disabled.
- **The typed writer refuses a change: an empty, blank or '!'-leading not-source pattern, or an approval whose shownGeneratedAt differs from the stored generatedAt because the patterns were generated again after the person looked.** (recoverable)
  - Detection: ReviewSettingsStore.apply returns { ok: false, detail }.
  - Response: apply answers { ok: false, error: { code: 'refused', message: detail } } with the writer's own words, which name the pattern or the version, and nothing is written. The client reloads the screen so a stale approval shows the new generatedAt and left-over files.
  - User impact: The person sees why the change did not happen and, for a stale approval, sees what the patterns now are before approving again.
- **The preview cannot run: the gatherer rejects, the repository is not a git working tree, or the committed-file list is over its limit.** (recoverable)
  - Detection: previewNotSource awaits the gatherer and finds a rejection or walk-incomplete entries in its ledger.
  - Response: A rejection answers 'preview-failed' with the reason; walk-incomplete entries return the files found with incomplete set to true.
  - User impact: The screen says the preview is unavailable or may be incomplete; saving the pattern is not blocked, because the preview is advice and the writer is the check.
- **The gatherer's matcher rejects a candidate pattern that passed the two rules, which it reports as a failed entry naming the pattern.** (recoverable)
  - Detection: previewNotSource finds a failed ledger entry for the candidate pattern.
  - Response: It returns { valid: false } with the entry's detail as the reason and lists no file.
  - User impact: The person is told the pattern is unusable before saving it.
- **A regeneration is requested while another one for the same repository is still running.** (recoverable)
  - Detection: regenerate checks an in-memory per-repository flag before it starts.
  - Response: It answers 'busy' and starts nothing; the flag clears when the running one finishes or fails, so a daemon restart leaves no stuck flag.
  - User impact: The client says a regeneration is already running and keeps its button disabled.
- **The language id given to regenerate is not in the registry.** (recoverable)
  - Detection: regenerate looks the unit up in the registry's units.
  - Response: It answers 'unknown-language' naming the id; the settler is not called.
  - User impact: The client shows the language as unknown; the screen only offers languages the registry holds, so this appears only with an out-of-date screen.
- **The settler rejects during regeneration, for instance because the model is unreachable.** (recoverable)
  - Detection: regenerate awaits settle and catches its rejection.
  - Response: It answers 'regenerate-failed' with the reason, releases the per-repository flag and leaves every stored version as it was, since the settler writes a version only through the typed store.
  - User impact: The person sees that regeneration failed and why, and the previous patterns stay in force.
- **A client calls a daemon that does not have the four methods (the client is newer than the daemon).** (recoverable)
  - Detection: The daemon answers 'method not found' to the first call.
  - Response: The client shows a message that the daemon is too old for the Review settings and disables the screen; it keeps no local copy of settings.
  - User impact: The person is told to update the daemon rather than shown an empty screen that looks like all-clear.
- **The daemon cannot be reached, or restarts while a regeneration is running.** (recoverable)
  - Detection: The client's call fails at the transport or times out.
  - Response: The client shows that it lost contact, disables editing and reloads the screen when the connection returns; a restart drops the in-memory flag and any half-finished regeneration, whose result was never stored.
  - User impact: No change appears applied that was not, and the person sees the stored state on reconnect.
- **Repository or service text in the screen (a file name, a pattern, a mirror host, a language id, a refusal detail) contains markup.** (terminal)
  - Detection: Client tests feed hostile strings through each client's rendering.
  - Response: Both clients draw such text as plain text: the VS Code panel escapes it before it enters the page, and the JetBrains section uses components that do not interpret markup. The text of a stop is shown through the reporter's plainText.
  - User impact: A file named like a script or an HTML tag cannot change what the screen shows or does.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A held entry with no heldToolVersionKey, or an unaccounted patterns-held file with no held entry of the same language containing it. | The StopReason is still produced and carries no approve-patterns remedy; the entry's own toResolve text carries the instruction, and the screen lists the pending approval from the stored record. |
| Two held entries of one language whose folders both contain an unaccounted patterns-held file, one inside the other. | The remedy comes from the entry with the longest containing folder; equal folders are ordered by tool version key. Folder '', '.' and './' all mean the repository root. |
| A failing-state entry whose toResolve is blank or only blanks. | The StopReason's toResolve is the fixed sentence built from its remedies, so a stop never reads as having nothing to do. |
| A ledger holding only audited, in-repository, skipped and not-checked entries. | The decision is 'complete' and its limits list every not-checked entry in order; none is reported as clean, because the reporter puts them under their own heading. |
| A ledger holding a skipped entry for an ignored uncommitted link. | It is neither a stop nor a limit: it stays a skipped entry that the reporter names. |
| A repository with several held entries and unaccounted files in one language. | Each entry gives its own StopReason; none is merged, so every file is named. |
| A not-source pattern that starts with '#', which gitignore reads as a comment. | The writer accepts it, the preview says it covers nothing and lists no file. |
| A not-source pattern that matches only files a language claims. | The preview lists nothing and says the pattern covers nothing, because claimed files are not skipped by an approval. |
| A pattern that matches more than 200 files. | Two hundred paths are returned in order with the total and truncated true; the screen says how many more there are. |
| A pattern the person has not yet saved is previewed while another is already stored. | Only the candidate is used for the preview, so the list is what this pattern alone would cover; the stored patterns are not mixed in. |
| A person saves the not-source list with a pattern that is already stored. | It keeps its stored approvedAt; only a new pattern is stamped by the daemon's clock. |
| A person saves with an empty list of patterns. | The stored list becomes empty; files that were covered become unaccounted at the next review. |
| Two windows edit the same list and save one after the other. | The later save replaces the list, since set-not-source and set-provenance replace what is stored; the screen after each save shows the stored result. This is stated as an open question. |
| Project tooling is turned on while the platform is not one of the proven platforms. | The change is stored, because it records permission and not capability; the screen lists the proven platforms, and the gate still refuses to run on an unproven one. |
| A client sends approve-patterns for a version that is active rather than held, or unknown. | The writer refuses it and the daemon passes its words through as 'refused'. |
| regenerate for a language that has no scope in the repository. | It returns an empty scopes list and the unchanged screen; nothing is generated and nothing is an error. |

**Invariants to preserve**

- A review never completes while any entry is unaccounted, held, unavailable, refused or failed; nothing, no flag and no setting, weakens the stop. [[c12]]
- Private packages, git or tarball sources and what the ignore rules leave out are declared limits, listed and never reported as clean, and they alone never stop a review. [[c33]]
- Every file in scope is claimed by a language, left out by the repository's .gitignore files or covered by a not-source pattern a person approved; anything else fails the review naming the file. [[c34]]
- Project code runs only with explicit per-repository permission, off by default; only a person using the settings screen can turn it on, and no MCP tool or agent-facing path writes the permission or an approval. [[c6]]
- A held pattern version is approved only by a person, for the tool version shown, and only when the generation time they were shown is still the stored one; the approval is remembered for that tool version. [[c30]]
- The repository's .gitignore files decide which folders a review skips, and not-source patterns are matched gitignore-style, so the screen's preview and the review use one matcher. [[c43]]
- Review settings are written only by the daemon, through the typed store on the existing serialised writer, and the flat repo.settings.get and repo.settings.set calls and the repoFields catalogue are left as they are. [[c44]]

## 7. Test strategy

**Test framework:** `node:test with node:assert/strict, run through the test coordinator and tsx, for the daemon and the VS Code extension (vscode-plugin/src/panels/__tests__ beside repo-config.test.ts and repo-fields-contract.test.ts); Kotlin with JUnit 5 for the JetBrains plugin (src/test/kotlin/ai/insors/insrc/jetbrains/settings, beside RepoFieldsContractTest.kt)`

**Test levels**

- **unit** — Prove the stop evaluator on its own: every cause, every remedy, the limits, the order, the held-entry pairing and the fail-closed errors.
  - Subjects: `stop-evaluator.test.ts: an entry in each of the unaccounted, held, unavailable, refused and failed states gives exactly one StopReason carrying its cause, subject, path, the fixed missing sentence followed by its detail, and the remedies fixed for its cause; a table-driven case covers each of the fifteen failing causes`, `stop-evaluator.test.ts: the remedy list of each of the fifteen causes equals the table in the LLD, in order, and tooling-refused names the tooling-permission setting, file-unaccounted names the not-source setting and every cause that has a remedy names at least one`, `stop-evaluator.test.ts: an entry's own toResolve text is kept as given, and a blank or all-blank toResolve is replaced by a sentence built from the remedies, so no stop has an empty instruction`, `stop-evaluator.test.ts: a ledger of only audited, in-repository, skipped and not-checked entries gives 'complete' whose limits are every not-checked entry in order, and none of the limits is in any stop`, `stop-evaluator.test.ts: git-url, tarball-url, source-not-accessible, undeclared-proxy and source-undetermined not-checked entries and a skipped ignored link are limits or skipped, never stops`, `stop-evaluator.test.ts: one entry in a failing state beside any number of limits gives 'stopped' with exactly that one stop`, `stop-evaluator.test.ts: a held entry with a heldToolVersionKey gets an approve-patterns remedy naming its language and key; an unaccounted patterns-held file takes the key of the held entry of its language with the longest containing folder, equal folders by key, and the folders '', '.' and './' mean the root`, `stop-evaluator.test.ts: a held entry with no key, a patterns-held file with no held entry of its language and a patterns-held file whose language id is null each get no approve-patterns remedy and still give a stop`, `stop-evaluator.test.ts: stops and limits are ordered by path, then subject, then language id with none first, by UTF-16 code unit, and the same ledger given in another order gives equal decisions`, `stop-evaluator.test.ts: the ledger is not changed and the text of a stop is not escaped`, `stop-evaluator.test.ts: an entries value that is not a list, an entry that is not an object, a state outside the nine, a failing-state entry with the cause declared-limit or an unknown cause, a not-checked entry with another cause and an empty ledger each raise a CoverageLedgerError naming the position and what was found`, `stop-evaluator.test.ts: no argument, option or ledger field turns a stop into 'complete': evaluate takes one parameter, the factory takes none, and a ledger entry carrying an extra 'ignore' or 'allow' field changes nothing`, `review-settings-rpc.test.ts: get on a registered repository with defaults returns tooling off, no mirrors, no private patterns, no approvals and no pending versions; with a held version it returns that version's language, key, generatedAt, groups and left-over files, and with only active versions it returns no pending approval`, `review-settings-rpc.test.ts: get on an unreadable record returns kind 'unreadable' with the detail and no values`, `review-settings-rpc.test.ts: apply makes each of the four changes through the store and returns the screen after the change; set-not-source stamps a new pattern with the injected clock and keeps the stored approvedAt of a pattern already stored`, `review-settings-rpc.test.ts: apply refuses put-patterns, an unknown kind, a missing field and a wrong type with invalid-request, writing nothing`, `review-settings-rpc.test.ts: apply passes the writer's refusal through as 'refused' with its words: an empty, blank or '!'-leading pattern and an approval whose shownGeneratedAt is not the stored generatedAt, and the stored record is unchanged afterwards`, `review-settings-rpc.test.ts: apply and regenerate on an unreadable record answer setting-unreadable and write nothing`, `review-settings-rpc.test.ts: every method answers repo-not-registered for a path that is not registered, before any read or write`, `review-settings-rpc.test.ts: previewNotSource checks the pattern with the writer's two rules and walks nothing for an empty, blank or '!'-leading pattern; the same verdict table as the shared fixture's pattern cases`, `review-settings-rpc.test.ts: previewNotSource passes the gatherer a store overlay whose read holds only the candidate as an approval and whose apply refuses, requests stored-only patterns and no graphs, and the real store is never written`, `review-settings-rpc.test.ts: previewNotSource lists the paths the ledger skipped as approved-not-source, at most 200, with the total, truncated and incomplete flags, and says a pattern covers nothing when none are skipped`, `review-settings-rpc.test.ts: previewNotSource turns a gatherer rejection into preview-failed and a failed entry for the candidate into valid false with the entry's detail`, `review-settings-rpc.test.ts: regenerate calls the settler once in regenerate mode for the unit of that language with the gate for the registered repository, answers unknown-language for an id the registry lacks, answers busy for a second call while the first is running and clears the flag after success and after a rejection, and runs no two settles at once`, `review-settings-rpc.test.ts: regenerate returns the settler's scopes and the screen after, and a rejected settler gives regenerate-failed with the stored record unchanged`, `review-settings-rpc.test.ts: the clock, registry, settler, gatherer and gates are the injected parts, so no test needs a model, a sandbox or a real clock`
  - Fixtures: `ledger builders for every state and cause (the fixtures.ts builders of the module extended)`, `stand-in ReviewSettingsStore over an in-memory record, including an unreadable one and a refusing one`, `stand-in PatternSettler, GathererFactory and PermissionGateFactory returning ready, held and unavailable scopes and a canned ledger`, `fixed clock`
- **integration** — Prove the daemon methods against the real typed store, a real gatherer over real folders and the real audit table, and that nothing agent-facing can reach them.
  - Subjects: `review-settings-rpc.integration.test.ts: against a temporary settings file and the real store, a set-not-source then a get shows the pattern with a daemon-stamped time, and a refused approval leaves the file byte-for-byte as it was`, `review-settings-rpc.integration.test.ts: an approve-patterns made with the shown generatedAt turns a held version active, and the same call after the version was put again with another generatedAt is refused as stale and shows the new time on the next get`, `review-settings-rpc.integration.test.ts: previewNotSource over a real temporary git repository with committed files, an ignored file, a nested clone and a file a stand-in language claims lists exactly the files the real gatherer marks approved-not-source for that pattern, and a gitignore-style folder, glob, anchored name and '**' pattern each match as the gatherer matches them`, `review-settings-rpc.integration.test.ts: the preview's list for each pattern equals the approved-not-source entries of a real gather run with that pattern saved as the stored approval, so the screen and the review cannot differ`, `review-settings-rpc.integration.test.ts: regenerate with a stand-in model on a real temporary repository stores a held version that then appears in get under pending, and a second regenerate started during the first is busy`, `repo-call-audit.test.ts: every one of the four methods has an audit entry, get and previewNotSource are read-only and apply and regenerate are daemon-store entries naming repo, and the existing audit-completeness test fails when an entry is removed`, `review-settings-no-agent-path.test.ts: no registered MCP tool, tool name, tool description or handler in src/mcp references a repo.reviewSettings method or the review settings writer, and the insrc_* tool catalogue holds no tool that writes the tooling permission or an approval`, `review-settings-no-agent-path.test.ts: the four methods are registered with the daemon's IPC handlers and are absent from the MCP server's tool list and its handler map`, `decision-1 agreement: one pattern-cases fixture (empty, blanks, leading '!', leading '#', a folder, a glob, an anchored name, a '**' path) gives the same accepted or refused verdict from the typed writer of Story s1 and from the preview check, with the same reason words`
  - Fixtures: `temporary settings file and real typed store`, `real temporary git repository builder with committed, ignored and nested-clone content (git configuration isolated from the machine)`, `stand-in language unit that claims some files`, `stand-in model for the settler`
- **contract** — Keep the daemon, the VS Code extension and the JetBrains plugin on one payload by having all three read the same fixture, and keep the wording the reporter relies on.
  - Subjects: `src/config/__tests__/review-settings-contract.test.ts: every sample in review-settings-screen.json (ready with all five sections, ready with defaults, unreadable, each refusal code) is produced byte-for-byte by the daemon handlers over the matching stand-in state`, `vscode-plugin/src/panels/__tests__/review-settings-contract.test.ts: the extension's gateway parses every fixture response into its types and rejects a response with a missing or extra required field`, `ReviewSettingsContractTest.kt: the plugin's gateway parses every fixture response into its data classes and rejects a response with a missing required field`, `the fixture's headings (Project tooling, Registry mirrors, Private name patterns, Not source, Pending pattern approvals) are the ones both clients draw, and the howToDeclare sentence of the reporter names the Registry mirrors heading and Review settings, checked in the daemon test`, `an old fixture field a client does not know is ignored by both clients, so a later daemon can add one`
  - Fixtures: `src/config/__tests__/fixtures/review-settings-screen.json`
- **unit** — Prove each client shows the screen model and sends the right calls, and that repository text cannot act as markup.
  - Subjects: `vscode-plugin/src/panels/__tests__/review-settings.test.ts: the panel shows the five sections together, from one get, with the fixed headings, for a ready payload`, `review-settings.test.ts: an unreadable payload shows its detail and no editing control, and a daemon that answers method-not-found shows the too-old message and no editing control`, `review-settings.test.ts: a pending approval shows its language, tool version key, generated time, groups and every left-over file before the approve control is enabled, and approve sends the shown generatedAt as shownGeneratedAt`, `review-settings.test.ts: a 'refused' answer to an approval reloads the screen and shows the writer's words; the approval is not shown as done`, `review-settings.test.ts: turning the tooling permission on asks for consent through the existing consent gate first and sends nothing when the person declines; turning it off sends at once`, `review-settings.test.ts: typing a not-source pattern and asking for its preview sends previewNotSource and shows the files, the total, 'more' when truncated, 'may be incomplete' when incomplete and the covers-nothing note; an invalid verdict shows the reason and disables Save for that pattern; Save sends set-not-source with every pattern in the list`, `review-settings.test.ts: the mirrors, private name patterns and not-source lists can be added to and removed from, each Save sends one change and the screen is replaced by the returned one`, `review-settings.test.ts: asking to regenerate a language disables its control while the call runs, shows 'busy' as a message, and reloads on success and failure`, `review-settings.test.ts: file names, patterns, hosts, language ids and refusal details holding markup such as '<img onerror>', '&amp;' and a closing script tag are drawn as text, and the page holds no element or attribute made from them`, `ReviewSettingsModelTest.kt: the model built from the fixture holds the same five sections, the same pending approval and the same enabled and disabled controls as the VS Code tests assert, for ready, unreadable and too-old daemon states`, `ReviewSettingsModelTest.kt: approving sends the shown generatedAt; a refusal reloads and keeps the writer's words; permission on asks for confirmation, off does not`, `ReviewSettingsModelTest.kt: a preview request, its truncated, incomplete and covers-nothing results and an invalid verdict map to the same states as the VS Code tests`, `ReviewSettingsSectionTest.kt: the section shows repository text through components that do not interpret markup, checked with strings that begin with '<html>' and contain tags and entities`
  - Fixtures: `the shared review-settings-screen.json fixture`, `stand-in gateway that records calls and answers from the fixture`, `the existing consent gate stand-in of repo-config.test.ts`, `a stand-in daemon RPC for Kotlin returning fixture answers`
- **unit** — Prove nothing else moved: the flat repository settings, the repo fields catalogue and the evaluator's file stay pure.
  - Subjects: `the existing repo-settings.test.ts, repo-fields-contract tests in the daemon, VS Code and JetBrains, and the terminal settings model tests pass unchanged, so repo.settings.get, repo.settings.set and config.catalog behave as before`, `stop-evaluator.ts imports only the coverage types and the reporter's error from the module, and holds no clock, file, network, settings or model call (a source check like the reporter's)`, `a type fixture in __type-tests__ shows that StopEvaluator offers evaluate and nothing else, that StopEvaluatorFactory offers create, and that a StopReason without resolveBy or a ResolveBy of another kind does not compile; types.test.ts compiles it with the others`
  - Fixtures: `the module's type-test project setup already used by types.test.ts`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac32` | `stop-evaluator.test.ts: an entry in each of the unaccounted, held, unavailable, refused and failed states gives exactly one StopReason carrying its cause, subject, path, the fixed missing sentence followed by its detail, and the remedies fixed for its cause; a table-driven case covers each of the fifteen failing causes`, `stop-evaluator.test.ts: the remedy list of each of the fifteen causes equals the table in the LLD, in order, and tooling-refused names the tooling-permission setting, file-unaccounted names the not-source setting and every cause that has a remedy names at least one`, `stop-evaluator.test.ts: an entry's own toResolve text is kept as given, and a blank or all-blank toResolve is replaced by a sentence built from the remedies, so no stop has an empty instruction` |
| `ac33` | `stop-evaluator.test.ts: an entry in each of the unaccounted, held, unavailable, refused and failed states gives exactly one StopReason carrying its cause, subject, path, the fixed missing sentence followed by its detail, and the remedies fixed for its cause; a table-driven case covers each of the fifteen failing causes`, `stop-evaluator.test.ts: the remedy list of each of the fifteen causes equals the table in the LLD, in order, and tooling-refused names the tooling-permission setting, file-unaccounted names the not-source setting and every cause that has a remedy names at least one`, `stop-evaluator.test.ts: a held entry with a heldToolVersionKey gets an approve-patterns remedy naming its language and key; an unaccounted patterns-held file takes the key of the held entry of its language with the longest containing folder, equal folders by key, and the folders '', '.' and './' mean the root` |
| `ac34` | `stop-evaluator.test.ts: an entry in each of the unaccounted, held, unavailable, refused and failed states gives exactly one StopReason carrying its cause, subject, path, the fixed missing sentence followed by its detail, and the remedies fixed for its cause; a table-driven case covers each of the fifteen failing causes`, `stop-evaluator.test.ts: one entry in a failing state beside any number of limits gives 'stopped' with exactly that one stop`, `stop-evaluator.test.ts: stops and limits are ordered by path, then subject, then language id with none first, by UTF-16 code unit, and the same ledger given in another order gives equal decisions` |
| `ac35` | `stop-evaluator.test.ts: a ledger of only audited, in-repository, skipped and not-checked entries gives 'complete' whose limits are every not-checked entry in order, and none of the limits is in any stop`, `stop-evaluator.test.ts: git-url, tarball-url, source-not-accessible, undeclared-proxy and source-undetermined not-checked entries and a skipped ignored link are limits or skipped, never stops`, `stop-evaluator.test.ts: no argument, option or ledger field turns a stop into 'complete': evaluate takes one parameter, the factory takes none, and a ledger entry carrying an extra 'ignore' or 'allow' field changes nothing` |
| `ac36` | `vscode-plugin/src/panels/__tests__/review-settings.test.ts: the panel shows the five sections together, from one get, with the fixed headings, for a ready payload`, `ReviewSettingsModelTest.kt: the model built from the fixture holds the same five sections, the same pending approval and the same enabled and disabled controls as the VS Code tests assert, for ready, unreadable and too-old daemon states`, `review-settings.test.ts: a pending approval shows its language, tool version key, generated time, groups and every left-over file before the approve control is enabled, and approve sends the shown generatedAt as shownGeneratedAt`, `review-settings-rpc.integration.test.ts: an approve-patterns made with the shown generatedAt turns a held version active, and the same call after the version was put again with another generatedAt is refused as stale and shows the new time on the next get`, `review-settings-rpc.integration.test.ts: the preview's list for each pattern equals the approved-not-source entries of a real gather run with that pattern saved as the stored approval, so the screen and the review cannot differ`, `review-settings-no-agent-path.test.ts: no registered MCP tool, tool name, tool description or handler in src/mcp references a repo.reviewSettings method or the review settings writer, and the insrc_* tool catalogue holds no tool that writes the tooling permission or an approval`, `src/config/__tests__/review-settings-contract.test.ts: every sample in review-settings-screen.json (ready with all five sections, ready with defaults, unreadable, each refusal code) is produced byte-for-byte by the daemon handlers over the matching stand-in state` |

## 8. Migration

**State before:** No code decides whether coverage is enough: the module's coverage.ts is types only and nothing builds, groups or evaluates a ledger (analyze bundle 1). The daemon exposes repository settings only as flat rows through repo.settings.get and repo.settings.set, built over the daemon's own repository settings store, each RPC method needs an audit entry, and no MCP tool forwards a daemon method (analyze bundle 2). The VS Code extension has one per-repository settings panel and gateway for those rows (analyze bundle 3), and the JetBrains plugin has the matching Kotlin model, section and gateway, with a shared fixture for the repo fields (analyze bundle 4). The terminal settings model is built from the repoFields catalogue only (analyze bundle 5). Stories s1 to s5 are built before this one: the sc2 and sc4 types, the typed review-settings writer, the permission gate, the pattern settler, the gatherer and the coverage reporter.

**State after:** The language-coverage module holds one more pure file, stop-evaluator.ts, that turns a ledger into 'complete' with its limits or 'stopped' with a StopReason for each entry that is unaccounted, held, unavailable, refused or failed, and nothing calls it until Story s9 does. The daemon registers four more IPC-only methods (repo.reviewSettings.get, apply, previewNotSource and regenerate) over parts it builds once, each with an audit entry; no MCP tool reaches them. One shared fixture describes their payloads and the pattern cases. The VS Code extension and the JetBrains plugin each have a Review settings screen beside the existing repository settings that shows permission, registry mirrors, private name patterns, approved not-source patterns and pending pattern approvals together and sends the four calls. repo.settings.get, repo.settings.set, config.catalog, the repoFields table and the terminal pane are unchanged.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add stop-evaluator.ts to the language-coverage module with the evaluator, its factory, the fixed cause table of 'missing' sentences and remedies, the held-entry pairing and its type fixture, with the unit tests. Nothing imports it yet. — ↩ rollbackable
2. Add review-settings-rpc.ts in the daemon with the four handlers, the screen, change, preview and services types, the in-memory overlay store for the preview, the per-repository regeneration flag and the unit tests over stand-in parts. Nothing registers it yet. — ↩ rollbackable _(needs: `The amendments adding heldToolVersionKey to sc2 and s6 as a consumer of sc7 are approved, and Stories s1 to s5 are built, because the handlers use the store, registry, settler, gatherer and gate.`)_
3. Add the review-settings-screen.json fixture and the daemon contract test that produces it from the handlers, and the pattern-cases test that holds the writer and the preview check to one verdict table. — ↩ rollbackable
4. Build the ReviewSettingsServices parts once in the daemon's handler runtime from the shipped registry, the typed store, the settler, the gatherer factory and the permission gate factory, register the four handlers beside the other repository handlers, add the four audit entries (get and previewNotSource read-only; apply and regenerate daemon-store naming repo), and add the integration tests and the no-agent-path test. This is the first step that makes the methods callable; it is the shared wiring Story s9 reuses. — ↩ rollbackable
5. Add the four gateway calls, the Review settings panel and its command to the VS Code extension, reusing the consent gate for turning permission on, with its tests and the extension's reading of the shared fixture. — ↩ rollbackable
6. Add the four DTO-backed gateway calls, the Review settings model and the section beside the per-repository section in the JetBrains plugin, with the Kotlin tests and their reading of the shared fixture. — ↩ rollbackable
7. Run the daemon, VS Code and JetBrains suites together, the existing repo-settings, repo-fields contract and terminal pane tests unchanged, and the module's type tests. A real-model check that regeneration stores a held version belongs to the acceptance suite of Story s10, not to this Story. — ↩ rollbackable

**Backward compat:** Everything is additive. repo.settings.get, repo.settings.set, config.catalog and the repoFields table are not touched, so existing clients and the terminal pane behave as before. The four new methods are not known to an older daemon: a newer client that calls one gets 'method not found' and shows that the daemon is too old, and an older client simply has no screen. An older daemon that later reads the settings file keeps the review record, because it is one optional key of the repository entry that Story s1 already made safe. The optional heldToolVersionKey on held ledger entries is ignored by every reader that does not know it. The evaluator has no caller until Story s9 uses it, so no existing behaviour changes; the security review's own handling stays as it is until then. Rolling the code back leaves any stored review record in place and unused.

## 9. Alternatives considered

### 9.1 a1: Pure stop evaluator plus daemon-built screen model behind four IPC-only methods — **CHOSEN**

One fixed cause-to-remedy table in a pure evaluator, and one daemon module that builds the whole Review settings screen model, so both clients are thin and show the same words.

Add stop-evaluator.ts to the language-coverage module: a pure evaluate(ledger) that turns every entry in a failing state (unaccounted, held, unavailable, refused, failed) into one StopReason with a fixed per-cause 'missing' sentence plus the entry's own detail, the entry's own toResolve text (or a fixed per-cause sentence when it is blank), and a fixed resolveBy list per cause; every not-checked entry becomes a limit and nothing else does. A held entry carries the tool version key of the held patterns in one optional field, heldToolVersionKey, proposed as an amendment to sc2 (the name toolVersionKey is already declared by the sc2 sketch and the amendment tool refuses it); the evaluator uses it for the approve-patterns remedy, and a patterns-held file takes the key of the held entry of its language whose folder contains it. An entry the evaluator cannot read raises the same CoverageLedgerError as the reporter, so nothing is dropped. Add one daemon module, review-settings-rpc.ts, with four methods that are never registered as MCP tools: repo.reviewSettings.get (returns one ReviewSettingsScreen: unreadable with its detail, or the permission, mirrors, private name patterns, approved not-source patterns, the pending approvals with generatedAt, groups and left-over files, the proven platforms and the fixed section headings), repo.reviewSettings.apply (the four person-made changes: tooling permission, provenance, not-source, approve-patterns carrying shownGeneratedAt; it never accepts put-patterns), repo.reviewSettings.previewNotSource (checks a candidate pattern with the same two rules as Story s1's writer and lists the files it would cover by running the real gatherer with an in-memory settings overlay whose only approval is the candidate, patterns 'stored-only' and no graphs, so the screen and the review cover the same files) and repo.reviewSettings.regenerate (runs the settler in 'regenerate' mode for one language over the repository). Each needs an audit entry. The VS Code panel and the JetBrains section only render the payload and send the four calls; one contract fixture holds sample payloads, requests and refusals that the daemon, VS Code and JetBrains tests all read.

### 9.2 a2: Raw settings read and apply; each client builds its own view and checks

The daemon only returns the stored ReviewSettings and applies changes; the VS Code and JetBrains screens each compose the view, wording and pattern check themselves.

Keep the pure stop evaluator as in a1. Add only three daemon methods, repo.reviewSettings.get (the ReviewSettings or SettingUnreadable as stored), repo.reviewSettings.apply (the same four changes) and repo.reviewSettings.regenerate, and let each client work out pending approvals (versions whose state is held), the section headings and the pattern check on its own. The preview of the files a pattern covers is left to each client over a repository file listing it fetches, or dropped.

**Rejected because:** The pattern check, the heading names and the held-version logic would be written twice, in TypeScript and Kotlin, and a client could not run the real gatherer, so its preview could list different files than the review skips; it is 'partial' on ac36 and sc8.

### 9.3 a3: Review settings as rows of the existing repoFields and repo.settings calls

Add review settings as flat rows to the repoFields table and let the existing repo.settings.get and repo.settings.set carry them, with no new daemon method.

Add rows to REPO_TRACKER_FIELDS for tooling permission, mirrors, private name patterns and not-source patterns, store lists as comma or newline joined strings, and expose pending approvals as read-only rows; the clients already render rows from the catalogue. Approval and regeneration would be a special value written through repo.settings.set.

**Rejected because:** Flat rows cannot carry approvals, lists, a preview or a regeneration, and repo.settings.set would write the lists around the typed writer of sc4; it violates ac36 and sc4.

## 10. UX

- [UX mock](./ux-mock.html)

## 11. References

- **[[c6]]** `doc` `docs/standalone/complete-language-coverage-across-reviews-E20261202ce5d9546/SPEC.md:13` — "Unsupported ecosystems or unresolved coverage gaps stop the review."
- **[[c12]]** `stakeholder` `user decision in chat on when the stop is enforced` — "go with option 1"
- **[[c30]]** `doc` `docs/plans/language-coverage-decisions.md:222` — "**Files that would drop out hold the review:**"
- **[[c33]]** `doc` `docs/plans/language-coverage-decisions.md:241` — "**A language that is not fully supported is an error:**"
- **[[c34]]** `doc` `docs/plans/language-coverage-decisions.md:247` — "**Every file must be accounted for:**"
- **[[c43]]** `doc` `docs/plans/language-coverage-decisions.md:32` — "**`.gitignore` decides what is skipped:**"
- **[[c44]]** `code` `src/workflow/config/repo-config-store.ts:46` — "export type EntryPatch = Readonly<Record<string, string | boolean | null>>;"
- **[[c60]]** `code` `src/workflow/language-coverage/coverage.ts:27` — "export type CoverageEntry ="
- **[[c62]]** `code` `src/daemon/repo-settings.ts:408` — "export function createRepoSettingsHandlers(deps: RepoSettingsDeps): RpcHandlers {"
- **[[c63]]** `code` `src/daemon/handler-runtime.ts:35` — "const SELF_GATED_METHODS: ReadonlySet<string> = new Set(['workflow.approve', 'workflow.approvePipeline', 'repo.settings.set']);"
- **[[c64]]** `code` `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/settings/RepoFieldsContractTest.kt:33` — "class RepoFieldsContractTest {"
- **[[c65]]** `code` `vscode-plugin/src/panels/repo-config.ts:189` — "export function renderRepoConfig(deps: RepoConfigRendererDeps): RepoConfigRenderer {"

## 12. Open questions

- Two windows that edit the same list and save one after the other: set-not-source and set-provenance replace what is stored, so the later save wins and the earlier window's change is lost until it reloads. Decide whether the change should carry the list it was based on and be refused when that differs.
- regenerate can run a model for minutes and the daemon call has no cancellation from the screen; decide the timeout each client uses and whether a person must be able to stop it.
- The four methods are not registered as MCP tools, but any local process, including an agent's shell, can still call the daemon socket directly; the rule against that is a written one, as for the other daemon methods. Decide whether a socket-level check for these four is wanted.
- The evaluator raises a CoverageLedgerError for an empty ledger so nothing completes on no record; Story s9 must decide how a scope with no file at all is reported.
- The sc2 amendment (heldToolVersionKey on held entries; named so, because the sc2 sketch already has a toolVersionKey on GeneratedPatternUse) must be carried into the Story s1 types and written by the Story s4 gatherer, so both LLDs need a small revision before they are approved; the sc7 amendment (AMD-ceb5eb0d010941f0-5, already filed) adds an implicit dependency of s6 on s4.
- The reporter's fixed 'how to declare' sentence (Story s5) must name the 'Registry mirrors' heading and 'Review settings', because a test here checks that; the s5 LLD words it only as a pointer to the mirrors setting.
- The daemon wiring of the shared parts (registry, store, settler, gatherer factory, gates) is built here first and reused by Story s9; the order of the two builds should be fixed in the plan.
- Self-audit gaps (partial): the repo.reviewSettings.* names are new within this Story's boundary and appear in no HLD sketch; some call sites are new files; invariants cite decision citations rather than analyzer bundles; the Epic constraints were scored through the acceptance criteria, not one by one.
