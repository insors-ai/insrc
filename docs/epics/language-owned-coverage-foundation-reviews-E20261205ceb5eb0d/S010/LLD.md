<!-- insrc:artifact LLD-ceb5eb0d010941f0-s10 -->

# LLD: STORY-ceb5eb0d010941f0-s10 — Prove a language's support is complete with one shared suite

## Summary

**Epic:** `language-owned-coverage-foundation-reviews`
**HLD base run:** `wf-1796474811055-9c4l91`
**HLD effective hash:** `71d88bcb48bb...`
**Tracker:** [insors-ai/insrc#544](https://github.com/insors-ai/insrc/issues/544)

This Story builds the one acceptance suite every language epic runs against its own example repositories, given the language's required list of package managers or build systems. For each example it makes an isolated audit setup, with a stand-in advisory source as the only source asked and nothing reaching the network, runs seven required cases (file relevance, review integration, direct auditing, transitive auditing, failure on a coverage gap, no credential in the generation prompt and nested projects) and reports each as passed, failed or skipped. A case that needs a tool or a model the machine lacks, or whose call to a configured model fails, is skipped, a missing case or a listed name with no example is a failure that names it, and a language is declared complete only when every case of every example passed.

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

**Does not apply**: No Story of this Epic has been built: there is no BUILD record for epic ceb5eb0d010941f0, only designs.

## 2. HLD context

> See **HLD-ceb5eb0d010941f0** § 2. Framework summary

**Rollout phase:** Phase F: the shared proof
**Owns:** `sc13` (Shared acceptance suite)
**Consumes:** `sc1` (Language unit and handlers), `sc2` (Coverage ledger vocabulary), `sc3` (Coordinate, source, graph and version model), `sc4` (Per-repository review settings), `sc5` (Tooling permission gate), `sc6` (Pattern settlement), `sc7` (Gathering and file accounting), `sc8` (Coverage report), `sc9` (Stop decision), `sc10` (Advisory client), `sc11` (Review snapshot), `sc12` (Audit runner)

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
- `s11`: Switching the build gate, package tool and analyzer to the registry after TypeScript support is fully built: asking the tool's version in the repository and using that version's listed commands, running each language's typecheck and tests where languages share a folder, per-language command settings that override them, keeping explicitly set commands, the package tool's error for an unsupported language, the analyzer's unknown test status, and the tests that pin today's behaviour until the switch.
- `s12`: Private implementation of s12: Security bootstrap on repository registration

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `AcceptanceSuiteFactory.create`

```typescript
create(parts?: AcceptanceParts): AcceptanceSuite
```

**Parameters:**
- `parts: AcceptanceParts` _(optional)_ — The factories and stand-ins each example's audit is built from. Absent means the shipped ones.

**Returns:** `AcceptanceSuite` — A suite that holds the parts and nothing between runs.

**Postconditions:**
- Exported as acceptanceSuiteFactory from a new suite module in a new acceptance folder of the language-coverage module.
- Nothing is read, run or sent until run is called, so the suite's own behaviour is tested with scripted parts.

### 3.2 `shippedAcceptanceSuite`

```typescript
shippedAcceptanceSuite(): AcceptanceSuite
```

**Returns:** `AcceptanceSuite` — The suite a language epic runs, built from the shipped factory each owning Story exports.

**Postconditions:**
- Takes no argument: a language epic supplies its unit, its examples and its required list and nothing else (ac72).
- Builds AcceptanceParts from the shipped language registry factory, a settings store opened over a given file, the settler, gatherer, permission gate, advisory source registry, advisory client, version comparers, stop evaluator, reporter, audit runner and snapshot builder factories, each from the factory its Story exports, a tool check that asks the machine, no real model unless one is configured for pattern generation, the operating system's temporary folder, a five-minute case time limit and the system clock.
- The advisory source registry it takes is the empty one, never the shipped list, so no real advisory source can be asked.
- It is the only place in this Story that names a neighbouring Story's export, so wiring a neighbour is a one-line change when that Story is built.

### 3.3 `AcceptanceSuite.run`

```typescript
run(unit: LanguageUnit, fixtures: readonly AcceptanceFixture[], roster: readonly string[]): Promise<AcceptanceReport>
```

**Parameters:**
- `unit: LanguageUnit` — The language under test.
- `fixtures: readonly AcceptanceFixture[]` — One example per entry of the language's required list.
- `roster: readonly string[]` — The language's required list of package managers or build systems, by the names its examples carry as ecosystem.

**Returns:** `Promise<AcceptanceReport>` — One result per required case of every example, named '<ecosystem>:<caseId>', one failed result for each listed name without an example, and declaredComplete.

**Postconditions:**
- Never rejects for a fault of the language or of an example: a handler that throws, hangs past the case time limit or returns an invalid answer fails its case with the reason as detail, and an example whose files cannot be read or whose temporary setup fails fails every one of its cases.
- Each entry of roster is matched with the fixtures by exact, case-sensitive name against ecosystem. An entry with no example is a failed result '<entry>:layout' saying no example was given for it, so a forgotten example is named and the language is not declared complete.
- An example whose ecosystem is not on the list fails its '<ecosystem>:layout' result, saying it is not on the list, and its cases are not run, so the list and the examples agree exactly.
- An entry repeated in the list counts once. With no entry and no example there is one failed result 'no-examples'; the report is never complete without an example.
- A name on the list is a package manager's or build system's, as the language states it; it is not the advisory service's ecosystem name, which a dependency's coordinate carries.
- The suite does not check that the list itself is right: a list that leaves out a required package manager or build system is not noticed.
- Each example is read from its own acceptance.json first; every required case without an entry is a failed result named '<ecosystem>:<caseId>' saying the entry is missing (ac60); an unreadable, invalid or duplicate-ecosystem example fails its '<ecosystem>:layout' result and its other cases are not run.
- A unit the registry refuses (a missing or inconsistent part) fails every case of every example, naming the refusal.
- A case is skipped, never passed, when the example needs a tool (needsTool) the machine does not have or a model (needsModel) that is not available; the detail names which. Layout results are never skipped.
- A case during which a call to a configured model failed, or was still unanswered when the case time limit passed, is skipped with the model's error as its detail, whatever else happened in the case (decision 74). The one exception is a planted credential found in a recorded prompt, which stays failed. A model that answers, however badly, never makes a case skipped. Any planted value in the model's error is removed before it is written.
- declaredComplete is true only when there is at least one result and every result passed; a skipped or failed result makes it false.
- Each example gets a new language registry holding only the unit, a settings store over a new file in its own temporary folder, a settler over a recording model, a new advisory source registry holding only the stand-in source, an advisory client over that registry with fixed advisory settings that enable only the stand-in and a transport that sends nothing, and an audit runner built from them. Nothing is shared between examples, the user's repository settings and the daemon's advisory settings are not read, and nothing touches the network.
- The gatherer the audit runner is given passes the default sweep and read limits explicitly, so a machine's daemon settings do not change a result. Its result is kept, so a case reads the projects the unit claimed from the same gathering the audit used.
- Examples run one after another and cases one after another, so nothing reaches a model or the temporary folder at the same time.

### 3.4 `REQUIRED_CASE_IDS`

```typescript
readonly ['relevance', 'review-integration', 'direct-audit', 'transitive-audit', 'coverage-gap', 'prompt-credentials', 'nested-project']
```

**Returns:** `readonly string[]` — The one list of cases every example must hold; no example is excepted.

**Postconditions:**
- relevance: for the example's changes, relevantFiles returns exactly the listed relevant files and isRelevant answers true for each of them and false for each listed file that is not relevant, over the file view the gatherer gives for the example and the pattern sets the settler settled over that view.
- review-integration: a real git repository made from the example's repo folder, a real snapshot of it, and the audit runner give a complete outcome whose scope states the commit and the named files and whose coverage lists every dependency subject the example names as audited.
- direct-audit: the example's direct dependency has an advisory result that is matched with the stated advisory id and a dependency marked direct.
- transitive-audit: the example's transitive dependency has an advisory result that is matched with the stated advisory id and a dependency not marked direct.
- coverage-gap: with the example's gap overlay laid over the repository the audit is stopped, and one of its stop reasons has the stated cause and path.
- prompt-credentials: every prompt (and response schema) the recording model saw while the settler worked on the example holds none of the example's planted credentials, which must themselves be present in the example's own files; the example states whether a prompt is expected (expectsPrompt), and a prompt that was expected but not built, or built when none was expected, fails the case.
- nested-project (decision 94): in the audit of the example, the unit claimed a project of its own at every folder the example lists, the audit is complete, and its coverage holds an entry (audited, in-repository or not checked as a declared limit) under each listed folder. A folder that only the outer project covers fails the case.

### 3.5 `readAcceptanceExample`

```typescript
readAcceptanceExample(fixture: AcceptanceFixture): Promise<{ readonly manifest: ExampleManifest; readonly records: readonly AdvisoryRecord[]; readonly missing: readonly RequiredCaseId[] } | { readonly invalid: string }>
```

**Parameters:**
- `fixture: AcceptanceFixture` — The example whose acceptance.json and advisories.json are read.

**Returns:** `Promise<{ manifest; records; missing } | { invalid }>` — The parsed manifest, the stand-in source's advisory records and the required cases the manifest lacks, or why the example cannot be used.

**Postconditions:**
- Never throws; an absent, unreadable or invalid file, an unknown schema version, an unknown case key or a path that leaves the example's folder is returned as invalid with the reason.
- A case entry that names a file the example does not hold is invalid, not missing.
- A record in advisories.json that is not in the advisory client's record form makes the example invalid, naming the record.
- A nestedProject entry lists at least two folders, each with the project file that marks it; at least one listed folder lies inside another, and each project file is in the example's repo directly in its folder. Otherwise the example is invalid.

### 3.6 `standInAdvisorySource`

```typescript
standInAdvisorySource(records: readonly AdvisoryRecord[]): { readonly source: AdvisorySource; readonly asked: readonly AdvisoryPackage[]; readonly transport: AdvisoryTransport; readonly sent: readonly { readonly url: string; readonly method: string }[] }
```

**Parameters:**
- `records: readonly AdvisoryRecord[]` — The advisory records an example's advisories.json holds.

**Returns:** `{ source; asked; transport; sent }` — An advisory source that answers from the records, the packages it was asked about, a transport that sends nothing and the list of anything that reached it.

**Postconditions:**
- The source is named 'stand-in', covers every ecosystem and is accepted by the source registry; its built-in address is one that cannot resolve.
- Its lookup answers every package as listed, with the records that name that ecosystem and package and no others; it never calls the context's send, so it needs no request or answer shape of any service.
- It is handed each package's ecosystem and name only; the client judges the installed version itself with the unit's comparer, so the audit cases also exercise the language's version comparison.
- The transport never opens a socket; anything sent to it is recorded and answered with a failure.
- The asked list shows which package names left the client.

### 3.7 `recordingPatternModel`

```typescript
recordingPatternModel(inner?: PatternModel): { readonly model: PatternModel; readonly prompts: readonly { readonly prompt: string; readonly responseSchema: object; readonly answered: boolean; readonly failure?: string }[] }
```

**Parameters:**
- `inner: PatternModel` _(optional)_ — The real model to forward to when the example needs one; absent means the model answers an empty object.

**Returns:** `{ model; prompts }` — A model that records every prompt and schema it is asked, whether the call was answered and why it failed.

**Postconditions:**
- Records before it forwards, so a prompt is kept even when the real model fails.
- Keeps with each prompt whether the forwarded call was answered and, when it rejected, its error; a rejection still reaches the caller.
- Without an inner model it answers an empty object and sends nothing anywhere; the prompt-credentials case reads only the prompts it records, never the answers.

### 3.8 `findPlantedSecrets`

```typescript
findPlantedSecrets(prompts: readonly { readonly prompt: string; readonly responseSchema: object }[], secrets: readonly string[]): readonly { readonly secret: string; readonly promptIndex: number }[]
```

**Parameters:**
- `prompts: readonly { prompt; responseSchema }[]` — What the recording model saw.
- `secrets: readonly string[]` — The credential values the example planted in its files.

**Returns:** `readonly { secret; promptIndex }[]` — Each planted value found in a prompt or schema and where; empty means none leaked.

**Postconditions:**
- Pure and never throws; compares the exact planted text, not a shape.
- Its callers report a leak by the value's index in the manifest and the prompt number and never write the value into a detail, a report or a log.

### 3.9 `renderAcceptanceReport`

```typescript
renderAcceptanceReport(report: AcceptanceReport): string
```

**Parameters:**
- `report: AcceptanceReport` — The suite's result for one language.

**Returns:** `string` — The text a language epic attaches to its approvals.

**Postconditions:**
- Pure. States the language, whether it is declared complete, every case with its status, and the detail of each failed or skipped case; a skipped case is never worded as passed.
- Repository and service text in the details is shown through the coverage reporter's plain-text escaping.

## 4. Data model changes

### 4.1 `AcceptanceParts and AcceptanceAvailability` — new

The factories and stand-ins a suite builds an example's audit from, plus the tool check, the optional real model, a temporary folder, a case time limit and a clock. A new type of the acceptance folder, added to sc13 by the approved amendment.

```
interface AcceptanceAvailability { toolAvailable(tool: string): Promise<boolean> }
interface AcceptanceParts { readonly registryFactory: LanguageRegistryFactory; readonly settingsStoreAt: (file: string) => ReviewSettingsStore; readonly settlerFactory: PatternSettlerFactory; readonly gathererFactory: GathererFactory; readonly gateProvider: PermissionGateFactoryProvider; readonly sourceRegistryFactory: AdvisorySourceRegistryFactory; readonly advisoryFactory: AdvisoryClientFactory; readonly comparersFactory: VersionComparersFactory; readonly evaluatorFactory: StopEvaluatorFactory; readonly reporterFactory: CoverageReporterFactory; readonly auditRunnerFactory: AuditRunnerFactory; readonly snapshotBuilderFactory: SnapshotBuilderFactory; readonly availability: AcceptanceAvailability; readonly model?: PatternModel | undefined; readonly temporaryParent: string; readonly caseTimeoutMs: number; readonly now: () => number }
```

**Call sites:**
- `src/workflow/language-coverage/registry.ts:19`

### 4.2 `the language's required list` — field-add

The package managers or build systems a language must have an example for, passed by the language to run as its third argument. It is not part of the language's description. Proposed as an addition to sc13.

```
run(unit: LanguageUnit, fixtures: readonly AcceptanceFixture[], roster: readonly string[]): Promise<AcceptanceReport>
```


### 4.3 `example layout and acceptance.json` — new

An example is a folder holding acceptance.json, a repo folder (the example repository), an optional gap folder (files laid over repo to make a coverage gap) and advisories.json (the stand-in source's records, each in the advisory client's record form: id, path, withdrawn flag, severity and the affected packages with their versions and ranges). acceptance.json has schemaVersion 1 and one optional entry per required case: relevance (changes, relevant, notRelevant), reviewIntegration (namedPaths, auditedSubjects), directAudit and transitiveAudit (coordinate, advisoryId), coverageGap (overlay folder, cause, path), promptCredentials (secrets and whether a prompt is expected) and nestedProject (the folders expected as projects of their own, each with the project file that marks it, at least one inside another). Paths stay inside the example's folder. A missing entry is a missing case; an entry naming an absent file is invalid.

```
interface ExampleManifest { readonly schemaVersion: 1; readonly relevance?: { readonly changes: ChangeSet; readonly relevant: readonly string[]; readonly notRelevant: readonly string[] }; readonly reviewIntegration?: { readonly namedPaths: readonly string[]; readonly auditedSubjects: readonly string[] }; readonly directAudit?: ExpectedAdvisory; readonly transitiveAudit?: ExpectedAdvisory; readonly coverageGap?: { readonly overlay: string; readonly cause: StopCause; readonly path: string }; readonly promptCredentials?: { readonly secrets: readonly string[]; readonly expectsPrompt: boolean }; readonly nestedProject?: { readonly projects: readonly { readonly directory: string; readonly projectFile: string }[] } }
interface ExpectedAdvisory { readonly coordinate: Coordinate; readonly advisoryId: string }
type RequiredCaseId = typeof REQUIRED_CASE_IDS[number]
```

**Call sites:**
- `src/workflow/language-coverage/__tests__/fixtures.ts`

### 4.4 `recorded model call` — new

What the recording model keeps for each call, so a case can tell a model that failed from one that answered.

```
interface RecordedPrompt { readonly prompt: string; readonly responseSchema: object; readonly answered: boolean; readonly failure?: string | undefined }
```


### 4.5 `AcceptanceCaseResult.caseId` — invariant-change

The sketch leaves caseId free text. Here it is '<ecosystem>:<caseId>' with a caseId from the required list, or 'layout' for an unusable example, a listed name with no example or an example not on the list, or the single 'no-examples', so a failure always names what failed.

```
caseId: `${string}:${RequiredCaseId | 'layout'}` | 'no-examples'
```


### 4.6 `acceptance folder of the language-coverage module` — new

New files under src/workflow/language-coverage/acceptance/: the suite and its factories, the case runners, the example reader, the stand-in advisory source and recording model, the report renderer and the shipped composition. They are ordinary source files (not test files) because each language epic's tests import them. Nothing in the daemon imports them.

```
export const acceptanceSuiteFactory: AcceptanceSuiteFactory; export function shippedAcceptanceSuite(): AcceptanceSuite
```

**Call sites:**
- `src/workflow/language-coverage/registry.ts:19`
- `src/workflow/language-coverage/__tests__/fixtures.ts`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc13` | implements | Implements the suite, its factory, the report and fixture types as the HLD sketches them with the approved amendment and the proposed one: run is called as run(unit, fixtures, roster) and the factory takes the optional parts. Adds the required case list, the example reader, the stand-in advisory source, the recording model, the planted-secret check and the report renderer. |
| `sc1` | consumes | Calls the unit's handlers (relevantFiles, isRelevant, inspectTools and generatePatterns through the settler, claimProjects through the gatherer) and registers only the unit under test in a new registry; takes no language decision, including which files mark a project. |
| `sc2` | consumes | Reads stop causes and ledger entry states when a case compares what the audit recorded with the example's expectation. |
| `sc3` | consumes | Reads each dependency's direct flag and coordinate to prove direct and transitive auditing, and builds the version comparers the advisory client needs. |
| `sc4` | consumes | Gives each example its own empty settings store over a file in its temporary folder, using the settings Story's store over a given path, so no user setting is read or written. |
| `sc5` | consumes | Builds the permission gate from its provider over the example's settings store; project tooling stays off unless the example's settings turn it on. |
| `sc6` | consumes | Builds the settler over the recording model, gives it the example's file view and reads its settled scopes as the pattern sets the relevance case uses. |
| `sc7` | consumes | Builds the gatherer from its factory for the audit runner with the default limits passed explicitly, keeps what it gathered so the nested-project case reads the claimed projects, and takes the example's file view from the gatherer (the file-view method is a draft amendment of the gathering Story); the suite never walks the example itself. |
| `sc8` | consumes | Builds the reporter for the audit and renders case details through its plain-text escaping. |
| `sc9` | consumes | Builds the stop evaluator for the audit; the coverage-gap case reads its stop reasons through the audit outcome. |
| `sc10` | consumes | Builds the advisory client from a new source registry holding only the stand-in source, fixed settings that enable only it, the version comparers, a transport that sends nothing and the clock. |
| `sc11` | consumes | Makes a real snapshot of the example's git repository with the builder factory for the audit and removes it afterwards. |
| `sc12` | consumes | Builds the audit runner from the composed parts and runs it on the snapshot; the review-integration, audit, gap and nested-project cases read its outcome. |

## 7. Error paths

**Error cases**

- **A language handler throws, rejects, or returns an answer of the wrong shape while a case runs (relevantFiles, isRelevant, inspectTools, generatePatterns or, through the audit, claimProjects and readGraph).** (recoverable)
  - Detection: Every call into the unit is wrapped in a guard that catches a throw or rejection and checks the shape of the answer against the sc1 type before the case uses it.
  - Response: The case fails with a detail naming the handler and the reason; the other cases of the example still run and the report is not complete.
  - User impact: The language epic sees which handler of which example broke, never a crash of the suite.
- **A handler or the audit never settles.** (recoverable)
  - Detection: Each case races its work against the case time limit (a part, five minutes by default) with a timer that is cleared when the case ends.
  - Response: The case fails with 'timed out after <limit>' naming the case, unless a model call is still unanswered (then it is skipped, below); the abandoned work is not waited for, and the temporary folders of the example are still removed.
  - User impact: A hanging language fails one case with a clear reason and the suite goes on, though an abandoned handler may keep running until the process exits.
- **A name on the required list has no example.** (recoverable)
  - Detection: run compares every entry of the list with the ecosystem names of the fixtures before the report is built.
  - Response: One failed result '<entry>:layout' saying no example was given for that name; the other examples still run.
  - User impact: A forgotten package manager or build system is named and the language is not declared complete.
- **An example's ecosystem name is not on the required list (the list lacks it, or one of the two is misspelt).** (recoverable)
  - Detection: run looks each fixture's ecosystem up in the list before the example is read.
  - Response: One failed result '<ecosystem>:layout' saying the name is not on the list; its cases are not run.
  - User impact: A list and examples that disagree are shown, and a misspelt name appears from both sides.
- **An example is unusable: its folder is missing, acceptance.json is absent, unreadable, not valid, of an unknown schema version or holds an unknown case key, a path in it leaves the example's folder or names a file the example lacks, a record in advisories.json is not in the record form, its nestedProject entry has no folder inside another or a project file outside its folder, or two fixtures name the same ecosystem.** (recoverable)
  - Detection: readAcceptanceExample reads and validates the example before anything runs and returns invalid with the reason.
  - Response: One failed result '<ecosystem>:layout' with the reason; the example's other cases are not run, and no other example is affected.
  - User impact: The language epic fixes its example and is told exactly which file and why.
- **An example's acceptance.json lacks the entry for a required case.** (recoverable)
  - Detection: readAcceptanceExample compares the manifest's entries with REQUIRED_CASE_IDS and returns the missing ones.
  - Response: Each missing case is a failed result '<ecosystem>:<caseId>' saying the entry is missing; the entries that are present still run.
  - User impact: The suite fails naming the missing case and the language is not declared complete (ac60).
- **The unit under test is refused by the registry because a required part is missing or inconsistent.** (recoverable)
  - Detection: register returns { registered: false, refusal }.
  - Response: Every case of every example fails with the refusal's missing and inconsistent parts as detail; no example is run.
  - User impact: A language that cannot register can never be called complete, and the epic sees what is missing.
- **The stand-in source is refused by the source registry, so an audit would have no source to ask.** (terminal)
  - Detection: register returns a refusal when the example's parts are composed.
  - Response: Every case of the example that needs the audit fails with the refusal as detail.
  - User impact: A change to the source rules that breaks the suite is loud, never a clean result with nothing asked.
- **The example's temporary setup fails: the temporary folder or the git repository cannot be made, git is not installed, or the snapshot builder refuses or fails.** (recoverable)
  - Detection: The setup step rejects, or the builder rejects with its refusal or failure error.
  - Response: Every case of that example that needs the setup fails with the cause as detail (not skipped, because the machine's tools are what the example declared); what was made is removed.
  - User impact: An infrastructure fault is reported as a failure, never hidden as a pass or a skip.
- **The real model the example needs is configured, but a call to it fails or is still unanswered when the case time limit passes.** (recoverable)
  - Detection: The recording model keeps each failed call's error and knows which calls are unanswered, whether or not the settler turned the failure into an unavailable scope.
  - Response: The case is skipped with the model's error as detail (planted values removed); a planted credential already found in a prompt still fails the prompt check. The example's other cases run.
  - User impact: The language is not declared complete and the report says the check could not run; the epic fixes the model setup and runs again.
- **A folder the example lists as a project of its own is not claimed as one, or the audit does not cover it.** (recoverable)
  - Detection: The projects claimed in the audit's gathering and the coverage entries are compared with the example's folders.
  - Response: The nested-project case fails naming each folder that is not claimed or not covered.
  - User impact: The language epic sees which nested project the build gate and the review would miss.
- **The audit runner rejects, or its outcome does not match the example's expectation (stopped when complete was expected, a different advisory id, a dependency with the wrong direct flag, no stop with the stated cause and path).** (recoverable)
  - Detection: The case compares the outcome with the manifest entry and the runner's rejection is caught.
  - Response: The case fails with the expected and the found values as detail.
  - User impact: The language epic sees which expectation was not met.
- **The prompt check cannot prove anything: a planted credential does not appear in the example's own files, or the manifest lists no credential.** (recoverable)
  - Detection: The case reads each planted value from the example's files before it looks at any prompt.
  - Response: The case fails saying the example plants no credential the language could have leaked.
  - User impact: An example that cannot test the rule never counts as a pass.
- **A planted credential appears in a prompt or response schema the language built.** (recoverable)
  - Detection: findPlantedSecrets compares each planted value with every recorded prompt and schema.
  - Response: The case fails naming the index of the planted value in the manifest and the number of the prompt, never the value itself.
  - User impact: The leak is reported (ac61) and the report that is attached to an approval holds no credential.
- **A temporary folder or snapshot cannot be removed after an example.** (recoverable)
  - Detection: remove or the folder removal rejects.
  - Response: The failure is logged and the example's results are unchanged; a later run's temporary folder has its own name.
  - User impact: A private folder may remain in the temporary area until the system cleans it.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| No fixtures are given and the required list is empty. | One failed result 'no-examples'; declaredComplete is false. |
| No fixtures are given and the required list is not empty. | One failed '<entry>:layout' result for each name on the list; declaredComplete is false. |
| The required list is empty but examples are given. | Each example fails as not on the list; declaredComplete is false. |
| A name appears twice on the list. | It counts once: one example satisfies it, and without one it is reported once. |
| A list name and an example name differ only in letter case. | They do not match: the name is reported as having no example and the example as not on the list. |
| The list itself leaves out a package manager or build system the language should support, and no example is given for it. | Nothing is noticed: the suite does not check the list (decision 73). |
| A language whose unit the registry refuses, with a listed name that has no example. | Every case of every example fails with the refusal, and the name without an example is still reported. |
| An example needs a tool (needsTool) that the machine does not have. | Every case of that example except layout is skipped, naming the tool; declaredComplete is false and no case is marked passed. |
| An example needs a model (needsModel) and none is configured. | Its cases that settle patterns are skipped, naming the model; the prompt-credentials case still runs over the recording model alone, since it reads only the prompts the language builds. |
| needsModel is not set, but a case that is not the prompt check asks the model. | That case fails saying the language asked a model the example did not declare it needed. |
| A configured model answers with patterns that lead to a wrong result. | The case is failed, not skipped. |
| A configured model rejects after the language had already put a planted credential in the prompt. | The prompt-credentials case is failed; the leak is not hidden by the skip. |
| The language builds no prompt for an example whose promptCredentials entry says expectsPrompt is false. | The case passes with a detail saying no prompt was built, as declared; with expectsPrompt true and no prompt it fails, because it proved nothing. |
| A language that claims only the root of an example holding a nested project file. | The nested-project case fails naming the nested folder, even when the relevance and audit cases pass. |
| A nested project with no dependencies of its own. | Its one project entry in the coverage covers it and the case can pass. |
| advisories.json holds no record for the example's direct or transitive dependency. | The audit finds it clean and the direct-audit or transitive-audit case fails with the expected advisory id and the clean outcome. |
| A record whose affected versions do not include the installed version, or an installed version the unit's comparer cannot order. | The client judges it, not the stand-in source: clean or version-uncomparable, and the case fails with what was found. |
| The same record lists several packages of one ecosystem. | The source answers each of them with that record; the client judges each package on its own. |
| The user's daemon settings enable other advisory sources or set other gathering limits. | No effect: the suite's settings and limits are fixed and only the stand-in source is asked. |
| Only private, git or in-repository dependencies in an example. | The source is asked about nothing; the asked list is empty and the audit cases fail if they expect an advisory. |
| Two examples of one language, one passing and one with a skipped case. | Both are reported in full; declaredComplete is false. |
| A gap overlay holding a link or a file no language claims. | The overlay is laid over the repository with links kept as links and never followed; the audit is stopped and the case compares the stop with the stated cause and path. |
| A transitive dependency that the language reads only from a lockfile the example commits. | The transitive-audit case passes when that dependency is matched and not marked direct; if the lockfile were absent the audit would stop and the case would fail with the reason. |
| The same unit run twice over the same examples. | The same results: each run builds new parts and temporary folders and shares nothing with the other. |
| The suite's own tests run with scripted parts that make a case skipped, missing or leaking. | The report shows exactly that status for that case and declaredComplete is false, with no real tool, model or network. |

**Invariants to preserve**

- A language is declared complete only when there is at least one result and every result passed; a skipped or failed result, a missing case, an unusable or missing example, a listed name without an example or an example not on the list makes it false, and no setting or argument weakens this. [[c20]]
- A case that needs a tool or a model the machine lacks, or whose call to a configured model failed, is reported as skipped and never as passed; a skip never hides a leaked credential. [[c87]]
- No credential value, planted or real, is written into a case detail, the rendered report or a log; a leak is named by its index and the prompt number only. [[c32]]
- The suite never reads or writes a user's repository settings, the daemon's advisory settings or any registered repository, and never opens a network connection: every example runs on its own empty settings store, a temporary git repository and a stand-in advisory source that is the only source in its registry. [[c85]]
- Model calls and temporary-folder work run one after another, never together, and the suite changes nothing the language-coverage module exports today. [[c32]]

## 8. Test strategy

**Test framework:** `node:test with node:assert/strict, run through the repository's test coordinator and tsx as in src/workflow/language-coverage/__tests__; live tests gated by INSRC_LIVE_TESTS=1 with skip set to a reason string when unset`

**Test levels**

- **unit** — Prove the pure and near-pure pieces: reading and validating an example, the stand-in advisory source, the planted-credential check, the recording model, the report text and the completeness rule.
  - Subjects: `example-reader.test.ts: a manifest with every entry gives no missing case and returns the advisory records; one lacking an entry names exactly that case; an absent, unreadable or invalid file, an unknown schema version, an unknown case key, a path leaving the example's folder, an entry naming an absent file and an advisories.json record that is not in the record form are each invalid with the reason`, `example-reader.test.ts: a nestedProject entry with fewer than two folders, with no folder inside another or with a project file that is not directly in its folder is invalid`, `stand-ins.test.ts: standInAdvisorySource is named 'stand-in', covers every ecosystem and is accepted by the source registry`, `stand-ins.test.ts: standInAdvisorySource answers each package as listed with the records that name that ecosystem and package and no others, gives one record to each package it names, never calls the context's send and records every package it was asked about`, `stand-ins.test.ts: the stand-in transport opens no socket, records anything sent to it and answers it with a failure`, `stand-ins.test.ts: findPlantedSecrets finds an exact planted value in a prompt and in a response schema, reports its index and the prompt number, finds nothing in clean text, and is pure`, `stand-ins.test.ts: recordingPatternModel keeps every prompt and schema before it forwards, records whether each call was answered and its error when the inner model rejects, passes the rejection on, and sends nothing anywhere without an inner model`, `report.test.ts: renderAcceptanceReport states the language, whether it is complete, every case with its status and the detail of each failed or skipped case; a skipped case is never worded as passed; the detail text is escaped and holds no planted credential`, `report.test.ts: declaredComplete is true only for a non-empty result list in which every result passed, and false for a skipped, a failed or an empty list`, `report.test.ts: caseId is '<ecosystem>:<caseId>' for a required case, '<ecosystem>:layout' for an unusable example, a listed name with no example or an example not on the list, and 'no-examples' when there is neither a list entry nor an example`
  - Fixtures: `A builder of temporary example folders (acceptance.json, repo, gap, advisories.json) that can omit or corrupt any one part`, `Advisory records for two ecosystems, one naming several packages`, `Prompt and schema lists with and without a planted value`
- **integration** — Run the real suite over scripted parts and real temporary git repositories to prove each required case, each status, the required list and the completeness rule, with stand-ins only for the neighbours' factories, the tool check and the model.
  - Subjects: `cases.test.ts: relevance passes when relevantFiles returns exactly the listed files and isRelevant answers true and false as listed, and fails naming the extra or missing file`, `cases.test.ts: review-integration passes when the audit is complete with the example's named files in its scope and every listed subject audited, and fails with the found outcome when it is stopped`, `cases.test.ts: direct-audit and transitive-audit pass when the stated dependency is matched with the stated advisory id and has the right direct flag, and fail naming what was found otherwise`, `cases.test.ts: the audit cases fail with what was found when the unit's version comparer judges the installed version clean or cannot order it`, `cases.test.ts: coverage-gap passes when the audit over the repository with the gap overlay is stopped with the stated cause and path, and fails when it completes or stops for another reason`, `cases.test.ts: prompt-credentials passes when every recorded prompt is free of the planted values, fails naming the manifest index and prompt number and never the value when one leaks, fails when no planted value is present in the example's files, and with no prompt passes only when the manifest says none is expected`, `cases.test.ts: nested-project passes when each listed folder is claimed as its own project and covered in a complete audit, a project with no dependency included, and fails naming a folder that only the outer project covers, one with no coverage entry, or a stopped audit`, `suite.test.ts: a configured model that rejects, or never answers, makes the case skipped with the model's error even when the settler reported the scope unavailable; a model that answers but leads to a wrong result makes it failed; a leak found before the failure stays failed; no planted value appears in the detail`, `suite.test.ts: a language that passes every case of every example, with one example for each name on its list, is declared complete`, `suite.test.ts: a name on the list with no example fails '<entry>:layout' naming it, the other examples run, and the language is not declared complete even when every one of them passes`, `suite.test.ts: an example whose name is not on the list fails '<ecosystem>:layout' and its cases are not run`, `suite.test.ts: a name repeated on the list counts once; names differing only in letter case do not match and are reported from both sides`, `suite.test.ts: an empty list with no fixtures gives 'no-examples'; an empty list with examples fails each as not on the list; a list with no fixtures fails each name`, `suite.test.ts: an example whose tool is missing has every case except layout skipped, naming the tool, and the language is not declared complete`, `suite.test.ts: an example that needs a model when none is configured skips the cases that settle patterns and still runs the prompt-credentials case`, `suite.test.ts: a language asking a model the example did not declare fails that case`, `suite.test.ts: an acceptance.json lacking an entry fails '<ecosystem>:<caseId>' naming the missing case, runs the other entries, and the language is not declared complete`, `suite.test.ts: two fixtures with one ecosystem fail layout`, `suite.test.ts: a unit the registry refuses fails every case of every example with the refusal's parts, and a listed name with no example is still reported`, `suite.test.ts: a source registry that refuses the stand-in source fails the cases that need the audit, never passing them with nothing asked`, `suite.test.ts: a handler that throws, one that returns the wrong shape and one that never settles each fail their case with the reason and the suite goes on`, `suite.test.ts: a setup failure (no temporary folder, git failing, the builder refusing) fails the cases that need it, removes what was made, and is never a skip or a pass`, `suite.test.ts: each example gets its own language registry, source registry holding only the stand-in source, empty settings store, recording model and temporary folders; nothing reaches the transport, no user setting is read or written and two runs give equal results`, `suite.test.ts: the user's daemon advisory settings and gathering limits have no effect on a result`, `suite.test.ts: a second stand-in language with its own examples and list runs through the same suite module with no change to it`, `suite.test.ts: examples, cases and model calls run one after another`
  - Fixtures: `A stand-in LanguageUnit factory from src/workflow/language-coverage/__tests__/fixtures.ts with scripted handlers (relevance answers, claims with and without the nested project, graph outcomes, a version comparer, a prompt that does or does not hold a secret, a throw, a hang)`, `A scripted AcceptanceParts whose factories return stand-in registry, settings store, settler, gatherer, gate, source registry, advisory client, comparers, evaluator, reporter, audit runner and snapshot builder with scripted outcomes`, `A real temporary git repository builder with committed files and an overlay, with git configuration isolated from the machine's`, `A scripted availability check and a scripted real model that answers, rejects or never answers`, `A fake clock and a short case time limit`
- **contract** — Pin the exported shapes and the rules language epics rely on.
  - Subjects: `acceptance.typecheck.ts (type fixture): AcceptanceFixture, AcceptanceCaseResult, AcceptanceReport and AcceptanceSuite match the sc13 sketch with run(unit, fixtures, roster), and a call without the list does not compile; AcceptanceSuiteFactory.create takes optional AcceptanceParts; a caller passing no parts compiles`, `REQUIRED_CASE_IDS is exactly relevance, review-integration, direct-audit, transitive-audit, coverage-gap, prompt-credentials and nested-project, in that order`, `shippedAcceptanceSuite takes no argument, takes the empty advisory source registry and never the shipped source list, and is the only module of the acceptance folder that names a neighbouring Story's export`, `The suite and its files are imported by no daemon, workflow or MCP module, and the module's existing exports and tests are unchanged`
- **live** — Run the shipped suite once for real on this machine, with INSRC_LIVE_TESTS=1.
  - Subjects: `suite.live.test.ts: the shipped suite over a stand-in language, a small committed example holding a nested project and its one-name list, with the real git, snapshot builder, settings store, gatherer, source registry, advisory client, stop evaluator, reporter and audit runner and the stand-in advisory source, passes every case and is declared complete`, `suite.live.test.ts: the same run with a real model configured for pattern generation passes the prompt-credentials case and records every prompt, or is skipped with the reason when no model is configured or a call to it fails`
  - Fixtures: `A stand-in language unit and a small example folder committed in the repository's test fixtures`, `A machine with git; a configured pattern model for the second subject`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac58` | `cases.test.ts: relevance passes when relevantFiles returns exactly the listed files and isRelevant answers true and false as listed, and fails naming the extra or missing file`, `cases.test.ts: review-integration passes when the audit is complete with the example's named files in its scope and every listed subject audited, and fails with the found outcome when it is stopped`, `cases.test.ts: direct-audit and transitive-audit pass when the stated dependency is matched with the stated advisory id and has the right direct flag, and fail naming what was found otherwise`, `cases.test.ts: the audit cases fail with what was found when the unit's version comparer judges the installed version clean or cannot order it`, `cases.test.ts: coverage-gap passes when the audit over the repository with the gap overlay is stopped with the stated cause and path, and fails when it completes or stops for another reason`, `cases.test.ts: nested-project passes when each listed folder is claimed as its own project and covered in a complete audit, a project with no dependency included, and fails naming a folder that only the outer project covers, one with no coverage entry, or a stopped audit`, `suite.test.ts: a language that passes every case of every example, with one example for each name on its list, is declared complete`, `suite.test.ts: a name on the list with no example fails '<entry>:layout' naming it, the other examples run, and the language is not declared complete even when every one of them passes`, `suite.test.ts: an example whose name is not on the list fails '<ecosystem>:layout' and its cases are not run`, `suite.test.ts: a source registry that refuses the stand-in source fails the cases that need the audit, never passing them with nothing asked`, `suite.test.ts: a handler that throws, one that returns the wrong shape and one that never settles each fail their case with the reason and the suite goes on` |
| `ac59` | `suite.test.ts: an example whose tool is missing has every case except layout skipped, naming the tool, and the language is not declared complete`, `suite.test.ts: an example that needs a model when none is configured skips the cases that settle patterns and still runs the prompt-credentials case`, `suite.test.ts: a configured model that rejects, or never answers, makes the case skipped with the model's error even when the settler reported the scope unavailable; a model that answers but leads to a wrong result makes it failed; a leak found before the failure stays failed; no planted value appears in the detail`, `report.test.ts: renderAcceptanceReport states the language, whether it is complete, every case with its status and the detail of each failed or skipped case; a skipped case is never worded as passed; the detail text is escaped and holds no planted credential`, `report.test.ts: declaredComplete is true only for a non-empty result list in which every result passed, and false for a skipped, a failed or an empty list` |
| `ac60` | `example-reader.test.ts: a manifest with every entry gives no missing case and returns the advisory records; one lacking an entry names exactly that case; an absent, unreadable or invalid file, an unknown schema version, an unknown case key, a path leaving the example's folder, an entry naming an absent file and an advisories.json record that is not in the record form are each invalid with the reason`, `suite.test.ts: an acceptance.json lacking an entry fails '<ecosystem>:<caseId>' naming the missing case, runs the other entries, and the language is not declared complete`, `suite.test.ts: two fixtures with one ecosystem fail layout` |
| `ac61` | `cases.test.ts: prompt-credentials passes when every recorded prompt is free of the planted values, fails naming the manifest index and prompt number and never the value when one leaks, fails when no planted value is present in the example's files, and with no prompt passes only when the manifest says none is expected`, `stand-ins.test.ts: findPlantedSecrets finds an exact planted value in a prompt and in a response schema, reports its index and the prompt number, finds nothing in clean text, and is pure`, `stand-ins.test.ts: recordingPatternModel keeps every prompt and schema before it forwards, records whether each call was answered and its error when the inner model rejects, passes the rejection on, and sends nothing anywhere without an inner model`, `suite.live.test.ts: the same run with a real model configured for pattern generation passes the prompt-credentials case and records every prompt, or is skipped with the reason when no model is configured or a call to it fails` |
| `ac72` | `suite.test.ts: a second stand-in language with its own examples and list runs through the same suite module with no change to it`, `acceptance.typecheck.ts (type fixture): AcceptanceFixture, AcceptanceCaseResult, AcceptanceReport and AcceptanceSuite match the sc13 sketch with run(unit, fixtures, roster), and a call without the list does not compile; AcceptanceSuiteFactory.create takes optional AcceptanceParts; a caller passing no parts compiles`, `suite.live.test.ts: the shipped suite over a stand-in language, a small committed example holding a nested project and its one-name list, with the real git, snapshot builder, settings store, gatherer, source registry, advisory client, stop evaluator, reporter and audit runner and the stand-in advisory source, passes every case and is declared complete` |

## 9. Migration

**State before:** The language-coverage module holds the draft language description, its registry (an empty shipped list at src/workflow/language-coverage/registry.ts:19) and its test units, with tests in src/workflow/language-coverage/__tests__ run by node:test through the repository's test coordinator; __tests__/fixtures.ts builds a stand-in unit. Nothing outside the module imports it and no acceptance suite, advisory client, snapshot builder or audit runner exists. Live tests elsewhere in the repository are skipped with a reason when INSRC_LIVE_TESTS is not 1, which is the only signal a run gives about a missing service. A language epic therefore has no shared way to prove a language is supported, no required case list, no example layout, no check that every required package manager or build system has an example, no check that nested projects are found and no check that a generation prompt holds no credential.

**State after:** A new acceptance folder of the language-coverage module holds the shared suite. A language epic calls shippedAcceptanceSuite().run(unit, fixtures, roster) with its unit, one example folder per package manager or build system and its required list of their names, and gets a report with one result per required case of every example (seven, the nested-project case among them), named '<ecosystem>:<caseId>', each passed, failed or skipped, a failed result for each listed name without an example or example not on the list, and declaredComplete, which is true only when every result passed. Each example is a folder with acceptance.json, a repo folder, an optional gap overlay and advisories.json. The suite builds each example's isolated audit from the neighbouring Stories' factories with its own stand-in advisory source, the only source in that audit's source registry, and a recording model, so no user or daemon setting, registered repository or network is touched. A rendered report text is attached to the epic's approvals. Nothing in the daemon, the workflow or the MCP server imports the suite; the module's existing exports and tests are unchanged.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the example reader, the example manifest types and the required case list as new files of a new acceptance folder, with their unit tests. Nothing imports them yet. — ↩ rollbackable
2. Add the stand-in advisory source, the recording pattern model and the planted-credential check, with their unit tests. — ↩ rollbackable
3. Add the report text renderer and the completeness rule, with their unit tests. — ↩ rollbackable
4. Add the seven case runners and the suite, with its matching of the required list against the examples, and its factory over the AcceptanceParts type, with the integration tests over scripted parts and real temporary git repositories, and the type fixture that pins the sc13 shapes. — ↩ rollbackable
5. Add the shipped composition as the one module that names the neighbouring Stories' exports, taking the empty advisory source registry and never the shipped one, and the stand-in language example used by the suite's own live test; wire each neighbour's export when that Story is built. — ↩ rollbackable
6. Run the live test (INSRC_LIVE_TESTS=1) once on this machine and record the dated result in the program's plan documents. — ↩ rollbackable

**Backward compat:** Purely additive. New files and tests are added to the language-coverage module; no existing exported name, type, behaviour or test changes, and nothing outside the module imports the suite, so no caller is affected. The sc13 contract is reshaped by the approved amendment (the suite is made with optional parts) and the proposed one (run also takes the required list), and no Story consumes sc13 yet. A language epic's own tests are the first callers and must supply only their unit, their example folders and their list. The suite's neighbours are consumed through the factories their Stories export, so it can be built and tested with scripted parts before they exist, and only the shipped composition waits for them. Reverting the change removes the suite and its fixtures and leaves every language and review untouched.

## 10. Alternatives considered

### 10.1 a1: A required third argument of run — **CHOSEN**

run(unit, fixtures, roster: readonly string[]); the suite matches the roster against the examples' ecosystem names both ways.

AcceptanceSuite.run takes, as a third required argument, the language's required list of package managers or build systems. Each entry is matched by exact name against AcceptanceFixture.ecosystem. An entry with no example is a failed result naming it, and an example whose name is not on the list is a failed result too, so the two agree exactly. The suite takes the shipped factories itself, isolates each example, uses the stand-in advisory source and reads one acceptance.json per example, which holds the required cases, the nested-project case among them. The sc13 change is one additive amendment.

### 10.2 a2: One request object holding the list and the examples

run(unit, { roster, examples }) replaces the two separate arguments.

AcceptanceSuite.run takes the unit and one request value with the required list and the fixtures. The matching rule and everything else are those of the first alternative. The sc13 amendment states a new request type and reshapes run's second argument.

**Rejected because:** It is partial on sc13: it reshapes an argument the sketch already has, which the amendment types do not express cleanly, and adds a request type nobody asked for.

### 10.3 a3: The list is part of the language's description

LanguageDescriptor gains a requiredEcosystems list that the suite reads; run(unit, fixtures) is unchanged.

Each language states its required list in its description, which the registry validates. The suite reads it from the unit under test and matches it against the examples' names, so run keeps its two arguments.

**Rejected because:** It violates sc1, which Story s1 owns, by adding the list to every language's description, and it is not what was decided: the language was to pass the list to the suite.

## 11. References

- **[[c6]]** `doc` `docs/standalone/complete-language-coverage-across-reviews-E20261202ce5d9546/SPEC.md:13` — "Unsupported ecosystems or unresolved coverage gaps stop the review."
- **[[c20]]** `doc` `docs/plans/language-coverage-decisions.md:77` — "18. A language is declared complete only when every acceptance case passed and none was"
- **[[c32]]** `doc` `docs/plans/language-coverage-decisions.md:235` — "37. **Each language builds its own generation prompt:** the language handler works out from the"
- **[[c85]]** `doc` `docs/plans/language-coverage-decisions.md:326` — "**Advisory sources are delegates, and fixed inputs are configurable**"
- **[[c86]]** `doc` `docs/plans/language-coverage-decisions.md:338` — "73. **The acceptance suite checks that every required package manager or build system has an example**"
- **[[c87]]** `doc` `docs/plans/language-coverage-decisions.md:343` — "74. **A check whose call to a configured model fails is reported as skipped**"
- **[[c88]]** `doc` `docs/plans/language-coverage-decisions.md:451` — "94. **In every language, a folder with its own project file is its own project and is checked**"
- **[[c90]]** `code` `src/workflow/language-coverage/registry.ts:19` — "export const SHIPPED_LANGUAGE_UNITS: readonly LanguageUnit[] = Object.freeze([]);"
- **[[c91]]** `code` `src/daemon/__tests__/model-check-vibe-live.test.ts:31` — "const LIVE = process.env['INSRC_LIVE_TESTS'] === '1';"
- **[[c92]]** `code` `src/workflow/language-coverage/__tests__/fixtures.ts:29` — "export function validUnit(changes: Partial<LanguageDescriptor> = {}, hooks: LanguageHooks = stubHooks()): LanguageUnit {"
- **[[c93]]** `doc` `docs/epics/language-owned-coverage-foundation-reviews-E20261205ceb5eb0d/HLD.md:369` — "### 5.13 sc13: Shared acceptance suite"

## 12. Open questions

- Amendment to approve: this design proposes adding roster: readonly string[] to sc13 (decision 73), so run is called as run(unit, fixtures, roster). It replaces the sentence of the approved AMD-ceb5eb0d010941f0-7 that says run is called as run(unit, fixtures).
- Decided in this design and open to change: the list and the examples must agree exactly. An example whose name is not on the list fails, names are matched with letter case, and a listed name without an example is reported as '<name>:layout'.
- Settled by the user: a failed call to a configured model is skipped (decision 74) and nested projects are a required case in every language (decision 94). This design's reading, to be corrected if wrong: a call still unanswered at the case time limit counts as failed; a leaked credential stays failed even when the model also failed; and every example proves nesting, so each package manager or build system of a language does.
- The nested-project case proves what the language claims and the review covers, which is the project list the build gate reads. Which of those projects the gate checks for a change is tested by Story s11.
- Definition wording back-flow (not applied): ac58 lists the cases the suite proves without nested projects, which decision 94 adds.
- HLD wording back-flow (not applied): the HLD s10 boundary and the purpose text of amendment AMD-ceb5eb0d010941f0-7 still say a stand-in advisory transport; this design uses a stand-in advisory source (decision 61 and Story s7's design). The sc10 sketch of the client factory also predates s7's sources and settings (draft amendment).
- Decided in this design and open to change: a prompt-credentials entry states expectsPrompt. A language that never builds a prompt for an example passes only when the example says none is expected, so the check can never pass having proved nothing. The HLD does not state this.
- Shapes taken from other Stories' unapproved designs: the gatherer's file view (s4, draft amendment AMD-ceb5eb0d010941f0-22), a settings store over a given path (s1's second factory, its name not pinned), and the advisory source, source registry, settings and record types (s7). A change to any of them at approval changes this design's wiring.
- The factory export names of the neighbouring Stories (registry, settings, settler, gatherer, permission gate, advisory source registry, advisory client, comparers, evaluator, reporter, audit runner, snapshot builder) are fixed when those Stories are built; only shippedAcceptanceSuite names them and wiring is a one-line change each.
- One live run on one platform is enough (decision 18): the suite's own live test runs once here; each language epic records its own dated run in its approvals.
- Loose invariant citations: the invariants cite decisions and the SPEC (c20, c87, c32, c85) rather than analyze bundles, because nothing is built yet; the serial-work invariant rests on the project's serial-call rule more than on c32.
- Self-audit gaps (partial): cd1 (new names that appear in no HLD sketch), dm1 (the cited call sites are where the new types are modelled, not callers), ep3 (invariants cite decisions, not bundles), alt2 (Epic constraints are scored through the acceptance criteria), sbdry3 (run's third argument and the stand-in source depart from the HLD's text, both raised) and sbdry5 (the design leans on other Stories' unapproved shapes).
