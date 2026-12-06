<!-- insrc:artifact LLD-ceb5eb0d010941f0-s3 -->

# LLD: STORY-ceb5eb0d010941f0-s3 — Follow the tools a project actually uses

## Summary

**Epic:** `language-owned-coverage-foundation-reviews`
**HLD base run:** `wf-1796474811055-9c4l91`
**HLD effective hash:** `f5839fc48dbc...`

This Story builds the settler that decides which patterns are in force for one language in one repository. It asks the language which tools and versions apply, using the machine's own tools from outside the repository and, when the permission allows, the repository's tool inside isolation. For each tool version it reuses what is stored, or has the language generate patterns once through a model, checks each generated pattern against a small safe pattern grammar, compares what the defaults match with what the generated groups match, and stores the result. When files the defaults match would drop out, the version is held with the files named and the project waits for the person's approval. Nothing calls the settler yet, and a real-model trial must pass before any language relies on generated patterns.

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

**Rollout phase:** Phase C: patterns and file accounting
**Owns:** `sc6` (Pattern settlement)
**Consumes:** `sc1` (Language unit and handlers), `sc2` (Coverage ledger vocabulary), `sc4` (Per-repository review settings), `sc5` (Tooling permission gate)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Reworking the existing module and its draft test units to the handler contract, including removal of the shared marker catalogue and any shared file-name rule; the description schema and its checker; the registry's refusal messages; the shipped list of units; the schema-version rule; the semver, Go module and custom orderings; how the review settings record is stored under the repository's own entry in the daemon's settings file, validated on read and written on the existing serialised writer queue with a new typed writer beside the flat key writer. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: The private copy tooling runs in and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms and how each platform is proven on a real machine before it is recorded, cancellation and the guidance for enabling permission. — owns `sc5`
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

### 2.1 `PatternSettlerFactory.create`

```typescript
create(parts: { readonly settings: ReviewSettingsStore; readonly model: PatternModel }): PatternSettler
```

**Parameters:**
- `parts: { readonly settings: ReviewSettingsStore; readonly model: PatternModel }` — The review settings store the stored patterns are read from and written to, and the model service generation asks.

**Returns:** `PatternSettler` — A settler that holds no state between requests except the lock described under settle.

**Postconditions:**
- Makes no call and reads nothing: the store and the model are used only when settle runs.
- A second factory over a stand-in clock, program lookup, scratch folder and file-comparison limits exists for tests; the shipped one uses the real ones.

### 2.2 `PatternSettler.settle`

```typescript
settle(request: SettleRequest): Promise<readonly SettledScope[]>
```

**Parameters:**
- `request: SettleRequest` — The registered repository whose settings count, the root, the one language, the tooling provider, the mode, the file view of the review's scope and an optional signal.

**Returns:** `Promise<readonly SettledScope[]>` — One settled scope per directory the language's inspection named, ordered by directory, or one 'unavailable' scope for directory '' with the default groups when the settlement could not start, so a caller always has something to record.

**Errors:**
- `AbortError` when The signal aborted before or during the settlement; nothing is stored after the abort is seen, and a write already handed to the writer completes.

**Preconditions:**
- settingsRepo is a registered repository; the daemon method that asks for the settlement checks that.
- request.unit is a registered unit; one language per request.

**Postconditions:**
- Rejects only for cancellation; every other failure is an 'unavailable' scope with the reason in detail.
- Runs one settlement at a time for the same repository and language; a second request waits, cancellably, and then sees what the first stored.
- Order of work: cancellation, the permission-free reads of the settings record (an unreadable record gives the unavailable scope), the language's inspection, the grouping of inspections by tool version key, then per key: reuse or generate, check, compare, store; per directory the scope is returned.
- 'stored-only' inspects and reads the record but never calls the model or writes; a key with no usable stored version is 'unavailable'. 'settle' reuses a stored version when its defaults digest is current and the files the defaults match but its groups do not are all among the files stored for it, and otherwise generates once for the key. 'regenerate' generates for every current key and keeps the stored version when generation fails.
- A version whose files left over are new or changed is stored again as held, with a new generatedAt, so an earlier approval does not cover it; one whose left-over files are the same keeps its approval.
- status 'ready': the set holds the stored generated groups and the language's default groups for the others, leftOver is empty. 'held': the set holds the default groups, leftOver names the files, and nothing is stored as active. 'unavailable': the set holds the default groups and detail says why.
- The settler never approves, never changes the permission and writes only put-patterns changes.
- Every session the language was handed is closed before settle returns; a session that reports its checkout changed makes every scope of the request 'unavailable'.

### 2.3 `ToolProbe.machine`

```typescript
machine(request: ToolingRequest): Promise<ToolingResult>
```

**Parameters:**
- `request: ToolingRequest` — A program name, its arguments and a time limit; the program is asked on the machine, outside the repository.

**Returns:** `Promise<ToolingResult>` — The exit code and output of the program run from an empty private folder, or exitCode null with the reason in stderr.

**Postconditions:**
- Never rejects: a program that is not a bare name, cannot be found, leads into the repository or the root, a time limit that is not a whole number of milliseconds from 1 to 2147483647, more output than 1 MiB in a stream and a cancelled request are answered in the result.
- Runs without a shell, in its own process group, with the environment the reviewed-repository helper builds for the root, from a new empty owner-only folder that is removed when the settlement ends.
- Nothing of the repository is read or run: the program is found on the search path outside the repository and the root.

### 2.4 `ToolProbe.repository`

```typescript
repository(directory: string): Promise<ToolingSession | ToolingRefusal>
```

**Parameters:**
- `directory: string` — The project's directory below the root.

**Returns:** `Promise<ToolingSession | ToolingRefusal>` — What the request's tooling provider answers for that directory, with the session wrapped so the settler can see whether it was closed and whether the checkout stayed unchanged.

**Preconditions:**
- Used only by a language that asks the repository's own tool.

**Postconditions:**
- Without permission the provider's refusal is returned unchanged and nothing of the repository runs.
- Asked at most once per directory per request by the settler's own bookkeeping; a second call returns a new session.

### 2.5 `PatternModel.ask`

```typescript
ask(prompt: string, responseSchema: object): Promise<unknown>
```

**Parameters:**
- `prompt: string` — The language's own generation prompt.
- `responseSchema: object` — The JSON schema the answer must satisfy.

**Returns:** `Promise<unknown>` — The answer, checked against the schema, from the provider the pattern-generation role resolves to.

**Errors:**
- `PatternModelUnavailable` when The role resolves to no usable provider or model, or the provider's call failed; the reason is the error's message.

**Postconditions:**
- Asks one question at a time: a second call waits for the first.
- Resolves the provider when first asked, not when made, and never builds one outside the role router's rules (a local or CLI provider only).
- Adds nothing to the prompt except, on the settler's second and third attempt at one generation, a closing paragraph naming why the previous answer was refused.

## 3. Data model changes

### 3.1 `SettleRequest, SettledScope, PatternSettler, PatternSettlerFactory` — new

The sc6 types as sketched, with the one field the proposed amendment adds (files on SettleRequest), in the language-coverage module beside the sc1 types, with the settler's code in a new settlement folder of the module and the factory exported as patternSettlerFactory. A directory is written as ClaimedProject.directory writes it.

**Call sites:**
- `src/workflow/language-coverage/unit.ts`

### 3.2 `defaults digest` — invariant-change

The value stored as LanguagePatternRecord.defaultsDigest is the lower-case hexadecimal SHA-256 of the canonical JSON of the language's default groups sorted by group id, each as its group id, role and default patterns in the order declared. A release that changes any default pattern, group or role changes it, which is what makes the stored versions of the language stale.

**Call sites:**
- `src/workflow/language-coverage/unit.ts`

### 3.3 `stored pattern version content` — new

A stored version holds only the generated groups: each is the complete list of patterns now in force for one of the language's own default group ids. A group the version does not name keeps its defaults. When the language answers that the defaults serve the tool version, the stored version is active with no groups and records that, so it is not asked again. generatedAt is the settler's clock. The left-over files are those a default pattern of the group matches and none of its generated patterns match, named by repository-relative path.

**Call sites:**
- `src/workflow/config/repo-config-store.ts:109`

### 3.4 `tool version key and directory rules` — new

A key is a non-empty text of at most 256 characters without control characters. Directories must be unique within one inspection, relative, with '/' separators, without '..' or a leading './'. A violation makes the whole inspection 'unavailable', because patterns cannot be tied to what the language could not name. The patterns of one key come from the first directory with that key, in directory order, and apply to every directory sharing it; the left-over files are compared over all of them.

**Call sites:**
- `src/workflow/language-coverage/unit.ts`

### 3.5 `restricted pattern grammar and limits` — new

A generated pattern is accepted only when it compiles as a regular expression with the unicode flag, is at most 256 characters, and uses only literals, escapes, character classes, the anchors ^ and $, '.', groups with alternation, the quantifiers ?, *, + and {n,m} with counts up to 100, and look-ahead groups; it uses no back-reference, no look-behind, no named group and no flag. A quantified group holds no quantifier, alternation or look-ahead, and a pattern holds at most three unbounded repetitions. A group has at most 64 patterns and a version at most 256. A generated group must name one of the language's default group ids, and its patterns replace the defaults of that group. Paths longer than 1024 characters are not matched by generated patterns. The language's own default patterns are not checked: they are insrc's code.

**Call sites:**
- `src/workflow/language-coverage/unit.ts`

### 3.6 `file comparison limits` — new

A settlement compares over at most 200,000 files and gives up after 60 seconds of matching, checked between files; either makes the key's scopes 'unavailable' as too large. The match of a pattern against a path is a test with the unicode flag, the same way a handler is told to apply it.

**Call sites:**
- `src/workflow/language-coverage/unit.ts`

### 3.7 `machine tool probe` — new

The probe's machine call uses the existing program lookup (applied to the root and, when different, to the registered repository), the reviewed-repository environment for the root, and the existing command runner from a new empty owner-only folder under the daemon's temporary folder with its own prefix; stale folders of that prefix older than a day are removed when a settlement starts. Pinned versions are not read by the settler: the language reads them as text through the file view.

**Call sites:**
- `src/daemon/tools/reviewed-repo-env.ts:102`
- `src/daemon/tools/reviewed-repo-env.ts:265`
- `src/daemon/tools/shell-helper.ts:163`

### 3.8 `pattern-generation model role` — new

A new role in the closed role registry, 'coverage.patterns', critical with default tier core: what the patterns say decides which files a review looks at, so accuracy governs and the core floor applies. The role registry's tests and the tier table in the daemon guide gain it.

**Call sites:**
- `src/config/role-taxonomy.ts`
- `src/indexer/doc-relations-provider.ts:30`

### 3.9 `pattern model service` — new

A PatternModel made from the analyze configuration and the registered repository: it resolves the role through the role router (as the document-relations selection does, requiring the family's definitions to list the model), builds the provider on first use, asks through the provider's structured completion with the given schema and up to three attempts, and serialises calls. A configuration that yields no provider makes every ask fail with the reason, which the settler turns into an unavailable scope.

**Call sites:**
- `src/indexer/doc-relations-provider.ts:55`
- `src/analyze/context/role-router.ts:167`
- `src/analyze/context/shaper-provider.ts:220`

### 3.10 `generation trial and record` — new

A live test run against a real model with a stand-in language that has its own prompt: it proves generation, the pattern check and the hold end to end. Its dated result is recorded in the program's plan documents. A language epic does not rely on generated patterns until the trial has passed, and a failed trial reopens this design.

**Call sites:**
- `docs/plans/language-coverage-decisions.md`

## 4. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc6` | implements | Implements the settler and its factory as sketched, plus the one added field proposed in the amendment: the caller's file view. |
| `sc1` | consumes | Calls inspectTools and generatePatterns on the unit's handlers and builds the ToolProbe and PatternModel instances the handlers are given. It adds nothing to the handlers and takes no language decision: the prompt, the tool names and the version key are the language's. |
| `sc4` | consumes | Reads the language's record through ReviewSettingsStore.read and writes only put-patterns changes through apply; it never approves, since the settings surface is the only way a person approves. |
| `sc5` | consumes | Hands the request's ToolingSessionProvider to the language through ToolProbe.repository and passes its refusals on unchanged; it asks for no session itself. |
| `sc2` | consumes | Writes no ledger entry. The set's generated groups are what the caller records as the generated patterns used, and a held or unavailable status with its detail is what it records as patterns-held or patterns-unavailable. |

## 6. Error paths

**Error cases**

- **The settings record cannot be read: the file is unreadable or malformed, or the review value has the wrong shape.** (recoverable)
  - Detection: ReviewSettingsStore.read answers SettingUnreadable when the settler reads the language's record at the start.
  - Response: One 'unavailable' scope for directory '' with the default groups and the store's detail; the language is not asked and nothing is generated or written.
  - User impact: The review stops naming the setting to fix; no patterns are chosen on a record that could not be read.
- **The language's inspection throws, returns a malformed answer, or names a directory twice, an absolute or climbing directory, or a tool version key that is empty, too long or has control characters.** (recoverable)
  - Detection: The settler wraps the call and checks every inspection against the directory and key rules before grouping.
  - Response: One 'unavailable' scope for directory '' with the default groups and detail naming the language, the directory or key and the rule.
  - User impact: The review stops naming which language could not say what tools apply.
- **A machine tool cannot be found, is not a bare name, leads into the repository or the root, fails to start, runs past its limit, or writes more than 1 MiB to a stream.** (recoverable)
  - Detection: The probe checks the name and the limit, resolves the program on the search path outside the repository and root, and watches the run's exit, timer and byte counts.
  - Response: ToolingResult with exitCode null and the reason in stderr; the language decides what a missing tool means, and the settler does not treat it as an error by itself.
  - User impact: A tool that is absent shows as an absent tool in the language's answer, not as a crash.
- **The repository's own tool is asked without permission, or on a platform not proven.** (recoverable)
  - Detection: The request's tooling provider answers a ToolingRefusal.
  - Response: The refusal is returned to the language unchanged; the settler does not ask again and does not fall back to running anything in the repository.
  - User impact: The language keeps working from the machine's tools and the pinned versions it reads as text.
- **A session the language was given reports that the checkout changed, or was never closed.** (recoverable)
  - Detection: The wrapper around the session records the close result; the settler closes any session left open when it finishes.
  - Response: Every scope of the request is 'unavailable' with detail saying the project's tool changed the checkout; nothing is stored.
  - User impact: A tool that altered the files can not set the patterns, and the person is told.
- **The model cannot be used: the role resolves to no listed model, the provider is missing, the call fails or stalls, or the answer does not meet the schema after the provider's own attempts.** (recoverable)
  - Detection: PatternModel.ask throws PatternModelUnavailable with the reason.
  - Response: The key's scopes are 'unavailable' with the reason; stored versions are untouched; other keys are still settled.
  - User impact: The review stops naming that patterns could not be generated and why; stored patterns for other tool versions still apply.
- **The language's generation throws, returns the wrong shape, or returns a group that names no default group of the language.** (recoverable)
  - Detection: The settler checks the answer against the groups the unit declares.
  - Response: The attempt is refused with the reason and generation is tried again, up to three attempts in all, the later ones with a closing paragraph naming the reason; after the third the key's scopes are 'unavailable'.
  - User impact: A model that invents a group cannot change what is covered.
- **A generated pattern does not compile, is too long, uses a construct outside the grammar, has too many unbounded repetitions, or a group or version has too many patterns.** (recoverable)
  - Detection: The pattern checker refuses it with the pattern text and the rule.
  - Response: As above: the attempt is refused with the reason and retried; after three attempts the key's scopes are 'unavailable' naming the pattern.
  - User impact: A pattern that could run for long never reaches a stored version.
- **A generation attempt changes what is stored: the answer arrives after the signal aborted.** (recoverable)
  - Detection: The abort state is checked after the model returns and before any write.
  - Response: The answer is dropped and the settlement rejects with AbortError.
  - User impact: A cancelled review leaves no new patterns behind.
- **The comparison covers more than 200,000 files or goes past 60 seconds of matching.** (terminal)
  - Detection: A file count and a clock checked between files.
  - Response: The key's scopes are 'unavailable' as too large, and nothing is stored for the key.
  - User impact: The person is told the repository is too large to settle, not given a partial answer.
- **The file view cannot list a directory or fails to read a file the language asks for.** (recoverable)
  - Detection: The view throws or rejects inside the language's handler or the settler's comparison.
  - Response: The language's own error ends its inspection or generation as above; in the comparison the key's scopes are 'unavailable' naming the directory.
  - User impact: Files that could not be listed are never taken as absent.
- **The write of a stored version is refused or fails.** (recoverable)
  - Detection: ReviewSettingsStore.apply answers ok false.
  - Response: The key's scopes are 'unavailable' with the store's detail; the version in force is the one stored before, if any, and none is used as ready.
  - User impact: Patterns are never used that were not stored for the next review.
- **'stored-only' meets a tool version with no stored version, or a stored version under another defaults digest.** (recoverable)
  - Detection: The record is compared with the key and the current digest.
  - Response: The key's scopes are 'unavailable' with detail saying patterns have to be settled first; the model is not called and nothing is written.
  - User impact: A caller that must not generate learns what is missing.
- **Two settlements for the same repository and language run together.** (recoverable)
  - Detection: A lock keyed by the registered repository and the language.
  - Response: The second waits, cancellably, and then reuses what the first stored.
  - User impact: Two reviews do not generate twice or replace each other's approvals.
- **The scratch folder for machine tools cannot be made or removed.** (recoverable)
  - Detection: The error of the folder's creation or removal is caught.
  - Response: Creation failure makes the machine probe answer exitCode null with the reason; removal failure is logged and a later settlement removes folders of that prefix older than a day.
  - User impact: A full disk does not crash the review.
- **The generation trial against a real model fails.** (recoverable)
  - Detection: The live trial test and its record in the plan documents.
  - Response: The trial's record is not made, language epics do not turn generated patterns on, and this design is reopened.
  - User impact: Generated patterns are not relied on until generation has been shown to work.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A language with no tools to inspect, or whose inspection returns an empty list. | An empty result; the walk's accounting of files is the caller's business. |
| Several directories share one tool version key. | One generation, from the first directory in order; the left-over files are compared over every directory; each directory gets its own scope with the same patterns. |
| A new directory with a stored, approved key appears and the stored groups would drop files in it that nobody saw. | The version is stored again as held with the new files named and a new generatedAt; the earlier approval does not cover it. |
| The same files are left over as the approved version recorded. | The version is reused as ready and nothing is written. |
| A held version whose left-over files have since changed. | It is stored again as held with the new list and a new generatedAt, so an approval of the old list is refused. |
| A held version, reused, in 'stored-only' mode. | Held scopes are returned and nothing is written. |
| Files that the generated group matches but the defaults do not. | They are not left over; only files the defaults match and the generated group does not are named. |
| A generated group that lists defaults plus new patterns. | No file is left over, the version is active and the scope is ready. |
| A generated group with no patterns at all. | Every file its defaults match is left over; the version is held. |
| The language answers that the defaults serve a tool version. | An active version with no groups is stored so the question is not asked again; the set holds the defaults. |
| A release changes a default pattern of the language. | The digest differs, the language's other stored versions are replaced by the put-patterns rule, and the next settlement generates again. |
| 'regenerate' produces the same groups as an approved stored version. | put-patterns keeps the approval, and the scope is ready. |
| 'regenerate' fails. | The scopes are 'unavailable'; the stored version is untouched and is used again by the next 'settle'. |
| A repository holding two languages, each settled by its own request. | Each language's record, tool versions, generated groups and approvals are separate; one language's failure does not touch the other's record. |
| The same tool version key under two different languages. | They do not share anything: the language id is part of every record. |
| A generated pattern with a look-ahead such as one excluding declaration files. | Accepted when it meets the limits; a look-behind or a back-reference is refused. |
| A path longer than 1024 characters. | Generated patterns do not match it; the defaults decide, so it may be left over and named. |
| A directory that is the root, written as an empty string. | Accepted, and the scope's directory is the empty string. |
| A root that is a review snapshot while the registered repository is another path. | The registered repository's settings are read and written; programs leading into either path are refused for the machine probe. |
| A language that pins a version in a file the view lists but cannot read. | The language's read error is its own to report; the settler treats a throw from inspection as an unavailable settlement. |
| The signal aborts while waiting for the lock, during inspection, during the model call, or between files. | AbortError, and no write after the abort is seen. |
| A model that answers valid JSON with extra groups for several languages. | Only groups the language's own default group ids name are accepted; others are refused as above. |

**Invariants to preserve**

- A program inside the reviewed repository, a link leading into it, or an interpreter it is started through that leads into it is never started, as the existing program lookup enforces; the machine probe uses the lookup and never widens it. [[c47]]
- The environment handed to a program carries only the listed variables, each path-valued one only when absolute and outside the repository, and no registry token or proxy value naming the repository; the machine probe uses it unchanged. [[c46]]
- The command runner never throws: spawn errors, time-outs and over-long output are reported in its result; the probe adds only its own checks in front of it. [[c48]]
- A role is a member of the closed registry with a criticality and a default tier; the router never throws for a role, and a critical role is clamped up to the core floor, which is what makes the new role's accuracy guarantee hold. [[c61]]
- A provider is built only through the role router rules and the definitions' list of models, a tier the capability does not support is refused before a provider is built, and a failure of the call is a provider failure; the pattern model follows the document-relations selection. [[c60]]
- A setting that cannot be read is never treated as a default: the strict entry read reports it, and the settler gives an unavailable scope on it. [[c57]]

## 7. Test strategy

**Test framework:** `node:test with node:assert/strict, TypeScript run through tsx by the repository's test coordinator, in the settlement folder's __tests__ folder as the other tests of the module do; the generation trial is a live test gated behind INSRC_LIVE_TESTS=1 and reported as skipped when unset`

**Test levels**

- **unit** — Prove the pattern checker, the digest, the comparison, the reuse and hold rules, the probe rules, the lock and the model service without a real tool or model.
  - Subjects: `pattern-check.test.ts: accepted shapes (anchored suffixes, alternations, classes, bounded repeats, a look-ahead that excludes declaration files) and every refusal: no compile, over 256 characters, back-reference, look-behind, named group, flags, a quantified group holding a quantifier, alternation or look-ahead, more than three unbounded repetitions, a count over 100, more than 64 patterns in a group and 256 in a version`, `digest.test.ts: the defaults digest is stable for the same groups in any group order, changes with any default pattern, group id or role, and is lower-case hexadecimal of length 64`, `comparison.test.ts: left-over files are those a default pattern matches and no generated pattern of the group matches; files only the generated group matches are not left over; a path over 1024 characters is not matched by generated patterns; the 200,000-file and 60-second limits make the key unavailable; the match is a unicode-flag test`, `settler-reuse.test.ts: settle reuses a stored version under the current digest when the left-over files are the same or fewer, and stores held again with a new generatedAt when they are new or changed; an approved version with the same files keeps its approval; stored-only never calls the model or writes and reports held or unavailable; regenerate keeps the stored version when generation fails; a changed digest causes generation`, `settler-keys.test.ts: inspections grouped by tool version key, one generation from the first directory in order, one scope per directory in order, each language's record separate, key and directory rule violations make the settlement unavailable, an empty inspection gives an empty result`, `settler-generation.test.ts: a null answer stores an active version with no groups; a group naming no default group is refused; three attempts with the refusal named in a closing paragraph, then unavailable; an answer arriving after an abort is dropped and nothing is written; a refused write makes the scopes unavailable`, `settler-lock.test.ts: two settlements for one repository and language run one after the other and the second reuses the first's version; different repositories or languages do not wait; waiting is cancellable`, `tool-probe.test.ts: machine accepts only a bare program name found outside the repository and the root, refuses a program leading into either path, a bad time limit and over-long output, runs from an empty private folder that is removed afterwards, uses the reviewed-repository environment, and never rejects; stale folders of its prefix older than a day are removed and others left`, `tool-probe.test.ts: repository passes a provider refusal on unchanged, wraps a session so a close that reports a changed checkout makes every scope unavailable, and closes sessions the language left open`, `pattern-model.test.ts: the model service resolves the role through the router on first ask, refuses a role assigned to a tier the router clamps up only as the router decides, refuses a family whose definitions list no model, serialises calls, appends nothing to a prompt except the settler's closing paragraph, and turns a provider failure into PatternModelUnavailable`, `role-taxonomy.test.ts: the role coverage.patterns is in the closed registry as critical with default tier core, ids stay unique, and a critical role is clamped to the core floor`, `settlement-state.test.ts: nothing is written by a settler that is made, and put-patterns is the only change kind it ever applies`
  - Fixtures: `an in-memory review settings store that applies the put-patterns rules`, `a scripted PatternModel and scripted language handlers`, `an in-memory file view with settable paths and a counter of calls`, `an injected clock, scratch folder and program lookup`, `temporary folders for the probe, including one shaped like a repository with a program inside it and a link leading into it`
- **integration** — Prove a settlement end to end over the real settings file, a real file view of a temporary repository and the real command runner.
  - Subjects: `settlement-flow.test.ts: a temporary repository with two languages, each settled by its own request over a real review settings store, ends with each language's groups, tool versions and approvals stored apart and an approval of one still standing after the other is regenerated`, `settlement-flow.test.ts: a held version approved through the store's approve-patterns change is reused as ready by the next settle without asking the model again`, `settlement-flow.test.ts: machine runs a real installed program from outside a temporary repository that holds a program of the same name, and runs the one on the search path`, `settlement-flow.test.ts: with permission off the repository probe returns the refusal and nothing of the repository is started; with a stand-in provider that grants a session, the session is closed and its checkout result is read`
  - Fixtures: `a temporary repository tree with a program of the same name as an installed tool`, `a stand-in tooling session provider`, `a temporary repository settings file`
- **live** — The generation trial: prove with a real model that a stand-in language's own prompt yields patterns the checker accepts and that the hold works before any language relies on generated patterns.
  - Subjects: `settlement.live.test.ts: the stand-in language builds its own prompt from a small fixture project, the model service answers through the pattern role, the checker accepts the answer, the comparison names the files a changed group would drop, and the settler stores a held version`, `settlement.live.test.ts: with a prompt that asks for an invalid pattern the settler refuses it, retries with the reason and ends unavailable or accepted, never stored invalid`, `settlement.live.test.ts: the dated result is written to the plan documents' trial record, and a failed run leaves no record`
  - Fixtures: `a real model reachable through the role router`, `a stand-in language unit with its own prompt and a fixture project whose test files follow a newer naming convention than the defaults`
- **contract** — Compile-time proof of the sc6 shapes.
  - Subjects: `settlement.typecheck.ts: PatternSettler, PatternSettlerFactory, SettleRequest (with the file view) and SettledScope have the sketched members and no others, a ready or held or unavailable status is the only status, and the factory's create takes exactly the store and the model`, `settlement.typecheck.ts: the probe and the model service satisfy ToolProbe and PatternModel`
  - Fixtures: `a file under src/workflow/language-coverage/__type-tests__ whose @ts-expect-error lines must each be a real error`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac14` | `tool-probe.test.ts: machine accepts only a bare program name found outside the repository and the root, refuses a program leading into either path, and never rejects`, `settlement-flow.test.ts: machine runs a real installed program from outside a temporary repository that holds a program of the same name, and runs the one on the search path`, `settlement-flow.test.ts: with permission off the repository probe returns the refusal and nothing of the repository is started` |
| `ac15` | `tool-probe.test.ts: repository passes a provider refusal on unchanged, wraps a session so a close that reports a changed checkout makes every scope unavailable, and closes sessions the language left open`, `settlement-flow.test.ts: with a stand-in provider that grants a session, the session is closed and its checkout result is read` |
| `ac16` | `settler-generation.test.ts: a null answer stores an active version with no groups; three attempts with the refusal named, then unavailable`, `settler-keys.test.ts: one generation from the first directory in order for a tool version key and one scope per directory`, `settlement.live.test.ts: the stand-in language builds its own prompt, the model service answers through the pattern role, and the settler stores a held version` |
| `ac17` | `pattern-check.test.ts: every accepted shape and every refusal of a generated pattern`, `settler-generation.test.ts: a group naming no default group is refused and an invalid pattern is never stored`, `settlement-flow.test.ts: the stored version's generated groups are what the report's patterns-used list is read from` |
| `ac18` | `comparison.test.ts: left-over files are those a default pattern matches and no generated pattern of the group matches`, `settler-reuse.test.ts: the version is stored held with the files named and the scope is held with the default groups`, `settlement.live.test.ts: the comparison names the files a changed group would drop and the settler stores a held version` |
| `ac19` | `settler-reuse.test.ts: an approved version with the same left-over files keeps its approval and is reused as ready without a model call, and one with new files is stored again as held`, `settlement-flow.test.ts: a held version approved through the store is reused as ready by the next settle without asking the model again` |
| `ac20` | `digest.test.ts: the digest changes with any default pattern, group id or role`, `settler-reuse.test.ts: a changed digest causes generation and regenerate generates for every current key` |
| `ac21` | `settler-keys.test.ts: each language's record is separate and the same key under two languages shares nothing`, `settlement-flow.test.ts: two languages settled by their own requests keep their groups, tool versions and approvals apart` |

## 8. Migration

**State before:** Nothing chooses a language's patterns for a repository. The module has no pattern types, no tool probe and no settler: unit.ts declares only the draft types and the refusing tooling provider answers every request with permission-off (bundle on the language-coverage module). The daemon runs a program found on the machine's search path only through the reviewed-repository environment, the program lookup and the command runner, which never throw (bundle on the process helpers). A feature that needs a model resolves a role through the role router and builds the provider from the definitions' list of models, as the document-relations selection does; there is no role for pattern generation, and the role registry is closed (bundle on the provider precedent). No repository setting holds generated patterns or approvals until the first Story adds them.

**State after:** The language-coverage module also holds a settlement folder: the settler with its factory, the machine tool probe, the restricted pattern checker, the defaults digest, the comparison of default and generated matches, and the pattern model service. The role registry gains the critical role coverage.patterns with default tier core. A live generation trial and its record exist in the plan documents. Nothing in a review calls the settler yet, and no language relies on generated patterns until the trial has passed.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the pattern checker, the defaults digest and the comparison of default and generated matches with their unit tests. They need only the sc1 pattern types of the first Story. — ↩ rollbackable _(needs: `Story s1 built`)_
2. Add the new role coverage.patterns to the closed role registry with its test, and the pattern model service over the role router with its tests. — ↩ rollbackable
3. Add the machine tool probe and the repository probe wrapper with their tests, reusing the program lookup, the reviewed-repository environment and the command runner unchanged. — ↩ rollbackable _(needs: `Story s2 built`)_
4. Add the settler: inspection, grouping by tool version key, reuse, generation with its attempts, storage through put-patterns, the hold, the lock and cancellation, with the unit and integration tests. — ↩ rollbackable
5. Run the generation trial against a real model with the stand-in language and record its dated result in the plan documents; language epics turn generated patterns on only after it passes, and a failure reopens this design. — ↩ rollbackable _(needs: `a model reachable through the role router`)_

**Backward compat:** Nothing existing is changed: the program lookup, the reviewed-repository environment, the command runner, the role router and the document-relations selection keep their behaviour and are only reused. The one edit to an existing file is the added role in the closed role registry, which no consumer enumerates apart from the registry's own test and the tier table in the daemon guide. The settings file gains nothing here, because the stored versions are the review record the first Story adds. Rolling the code back leaves any stored versions in place and unused.

## 9. Alternatives considered

### 9.1 a1: Settler with a restricted-pattern checker, a new model role and one settlement per tool version — **CHOSEN**

One settler in a new settlement folder of the language-coverage module; generated patterns must fit a small safe pattern grammar; a new critical model role serves the generation; stored patterns are reused unless the defaults, the tool version or the files they would drop have changed.

Add a settlement folder beside the module's other code. PatternSettlerFactory.create builds a settler over the review settings store and a PatternModel. settle() runs per request: (1) build a read-only file view of the root that follows no links and bounds each read; (2) call the language's inspectTools with that view and a ToolProbe the settler builds: machine() runs the program outside the repository through the existing runShell helper from a neutral empty folder with the reviewed-repository environment and a program lookup that refuses anything leading into the repository or root, and repository() hands back the tooling provider's session; (3) group the inspections by tool version key; (4) for each key reuse the stored version when its defaults digest matches the language's current default groups (a digest of the groups in a fixed order) and the files the defaults match but the stored groups do not are all among the files the person was shown; otherwise ask the language to generate once, from the first directory with that key; (5) check each generated pattern with a restricted-pattern checker (a small parser for a safe subset: no back-references, no look-around, no flags, a quantified group holds no quantifier or alternation, a length and count limit, a limit on unbounded repetitions), refuse a generated group naming no default group, re-ask the model up to twice with the reason, and report 'unavailable' when it still fails; (6) compare default and generated matches over the files of every directory sharing the key, store the version through put-patterns as active when nothing is left over and held, with the named files, when something is; (7) return one SettledScope per directory, held ones carrying the default groups and the left-over files. The model service is a lazy PatternModel over the role router with a new critical role, default tier core, so accuracy governs and the core floor applies; it asks one question at a time and returns the value checked against the response schema. Modes: 'stored-only' inspects but never asks the model or writes; 'regenerate' asks again for the current keys and lets put-patterns keep an unchanged approval. A live trial against a real model with a stand-in language proves generation, the checker and the hold before any language relies on it, and its result is recorded in the plan documents.

### 9.2 a2: Linear-time pattern engine

Validate and match every generated pattern with a linear-time regular-expression library, so any syntax that engine accepts is allowed.

Add a linear-time engine (for example RE2 bindings) as a dependency. The settler compiles each generated pattern with it, refuses what it cannot compile, and uses it for the comparison of default and generated matches, so no restricted grammar is needed and the model may use any construct the engine supports. The rest of the settler is as in the first alternative: inspection through the probe, one generation per tool version, the hold, storage through put-patterns, a new model role.

**Rejected because:** Gives a hard time bound but checks and compares patterns with an engine other than the one the handlers use, and needs a native dependency qualified on three platforms before anything runs.

### 9.3 a3: Worker-guarded matching of any pattern

Accept any pattern that compiles, and run its validity trial and the comparison in a worker thread that is ended after a time limit.

The settler compiles each generated pattern with the standard engine and runs the comparison of default and generated matches in a worker thread; a worker that does not answer within a limit is ended and the pattern refused as unbounded. The rest is as in the first alternative.

**Rejected because:** Keeps the engine the handlers use, but decides whether a pattern is bounded by running it, so a stored, approved pattern is not guaranteed bounded on other files or other machines.

## 10. References

- **[[c6]]** `doc` `docs/standalone/complete-language-coverage-across-reviews-E20261202ce5d9546/SPEC.md` — "Unsupported ecosystems or unresolved coverage gaps stop the review."
- **[[c21]]** `doc` `docs/plans/language-coverage-decisions.md:50` — "**Platforms:** Linux, macOS and WSL2."
- **[[c26]]** `doc` `docs/plans/language-coverage-decisions.md:198` — "**The review framework takes no language decisions:**"
- **[[c27]]** `doc` `docs/plans/language-coverage-decisions.md:204` — "**The search regexes find file paths, and follow the installed tools:**"
- **[[c28]]** `doc` `docs/plans/language-coverage-decisions.md:210` — "**How a handler inspects tools:**"
- **[[c29]]** `doc` `docs/plans/language-coverage-decisions.md:216` — "**Pattern groups with defaults:**"
- **[[c30]]** `doc` `docs/plans/language-coverage-decisions.md:222` — "**Files that would drop out hold the review:**"
- **[[c33]]** `doc` `docs/plans/language-coverage-decisions.md:241` — "**A language that is not fully supported is an error:**"
- **[[c34]]** `doc` `docs/plans/language-coverage-decisions.md:247` — "**Every file must be accounted for:**"
- **[[c46]]** `code` `src/daemon/tools/reviewed-repo-env.ts:102` — "export function reviewedRepoEnvironment(reviewedRepo: string, parent: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {"
- **[[c47]]** `code` `src/daemon/tools/reviewed-repo-env.ts:265` — "export function findReviewedProgram(name: string, reviewedRepo: string, env: NodeJS.ProcessEnv): ProgramLookup {"
- **[[c48]]** `code` `src/daemon/tools/shell-helper.ts:163` — "export function runShell("
- **[[c57]]** `code` `src/workflow/config/repo-config-store.ts:109` — "export function readRepoEntry(repoPath: string, configPath: string = repoConfigPath()): ReadResult {"
- **[[c60]]** `code` `src/indexer/doc-relations-provider.ts:55` — "export function selectDocRelationsProvider("
- **[[c61]]** `code` `src/config/role-taxonomy.ts:108` — "{ id: 'security.review', criticality: 'critical', defaultTier: 'core' },"
