<!-- insrc:artifact LLD-ceb5eb0d010941f0-s10 -->

# LLD: STORY-ceb5eb0d010941f0-s10 — Prove a language's support is complete with one shared suite

## Summary

**Epic:** `language-owned-coverage-foundation-reviews`
**HLD base run:** `wf-1796474811055-9c4l91`
**HLD effective hash:** `f5839fc48dbc...`

This Story builds the one acceptance suite every language epic runs against its own example repositories. For each example it makes an isolated audit setup, runs six required cases (file relevance, review integration, direct auditing, transitive auditing, failure on a coverage gap and no credential in the generation prompt) and reports each as passed, failed or skipped. A case that needs a tool or a model the machine lacks is skipped, a missing case is a failure that names it, and a language is declared complete only when every case of every example passed.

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

**Does not apply**: Standalone Story run: no other Story of this Epic has an approved BUILD yet, so there is nothing already built to analyse.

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
- Takes no argument: a language epic supplies its unit and its examples and nothing else (ac72).
- Builds AcceptanceParts from the shipped registry factory, an isolated settings factory, the settler, gatherer, permission gate, advisory client, version comparers, stop evaluator, reporter, audit runner and snapshot builder factories, each from the factory its Story exports, a tool check that asks the machine, no real model unless one is configured for pattern generation, the operating system's temporary folder, a five-minute case time limit and the system clock.
- It is the only place in this Story that names a neighbouring Story's export, so wiring a neighbour is a one-line change when that Story is built.

### 3.3 `AcceptanceSuite.run`

```typescript
run(unit: LanguageUnit, fixtures: readonly AcceptanceFixture[]): Promise<AcceptanceReport>
```

**Parameters:**
- `unit: LanguageUnit` — The language under test.
- `fixtures: readonly AcceptanceFixture[]` — One example per ecosystem of the language's pinned roster.

**Returns:** `Promise<AcceptanceReport>` — One result per required case of every example, named '<ecosystem>:<caseId>', and declaredComplete.

**Postconditions:**
- Never rejects for a fault of the language or of an example: a handler that throws, hangs past the case time limit or returns an invalid answer fails its case with the reason as detail, and an example whose files cannot be read or whose temporary setup fails fails every one of its cases.
- Each example is read from its own acceptance.json first; every required case without an entry is a failed result named '<ecosystem>:<caseId>' saying the entry is missing (ac60); an unreadable, invalid or duplicate-ecosystem example fails its '<ecosystem>:layout' result and its other cases are not run.
- No fixtures at all gives one failed result 'no-examples'; the report is never complete without an example.
- A unit the registry refuses (a missing or inconsistent part) fails every case of every example, naming the refusal.
- A case is skipped, never passed, when the example needs a tool (needsTool) the machine does not have or a model (needsModel) that is not available; the detail names which. Layout results are never skipped.
- declaredComplete is true only when there is at least one result and every result passed; a skipped or failed result makes it false.
- Each example gets a new registry holding only the unit, an empty settings store, a settler over a recording model, an advisory client over the suite's own stand-in transport and an audit runner built from them; nothing is shared between examples and nothing touches the user's repository settings or the network.
- Examples run one after another and cases one after another, so nothing reaches a model or the temporary folder at the same time.
- The suite cannot know a language's pinned roster; it reports on the examples it is given, and a language epic's own test asserts that the ecosystems of its examples equal its pinned roster.

### 3.4 `REQUIRED_CASE_IDS`

```typescript
readonly ['relevance', 'review-integration', 'direct-audit', 'transitive-audit', 'coverage-gap', 'prompt-credentials']
```

**Returns:** `readonly string[]` — The one list of cases every example must hold; no example is excepted.

**Postconditions:**
- relevance: for the example's changes, relevantFiles returns exactly the listed relevant files and isRelevant answers true for each of them and false for each listed file that is not relevant, over the pattern sets the settler settled.
- review-integration: a real git repository made from the example's repo folder, a real snapshot of it, and the audit runner give a complete outcome whose scope states the commit and the named files and whose coverage lists every dependency subject the example names as audited.
- direct-audit: the example's direct dependency has an advisory result that is matched with the stated advisory id and a dependency marked direct.
- transitive-audit: the example's transitive dependency has an advisory result that is matched with the stated advisory id and a dependency not marked direct.
- coverage-gap: with the example's gap overlay laid over the repository the audit is stopped, and one of its stop reasons has the stated cause and path.
- prompt-credentials: every prompt (and response schema) the recording model saw while the settler worked on the example holds none of the example's planted credentials, which must themselves be present in the example's own files; the example states whether a prompt is expected (expectsPrompt), and a prompt that was expected but not built, or built when none was expected, fails the case.

### 3.5 `readAcceptanceExample`

```typescript
readAcceptanceExample(fixture: AcceptanceFixture): Promise<{ readonly manifest: ExampleManifest; readonly missing: readonly RequiredCaseId[] } | { readonly invalid: string }>
```

**Parameters:**
- `fixture: AcceptanceFixture` — The example whose acceptance.json is read.

**Returns:** `Promise<{ manifest; missing } | { invalid }>` — The parsed manifest and the required cases it lacks, or why it cannot be used.

**Postconditions:**
- Never throws; an absent, unreadable or invalid file, an unknown schema version, an unknown case key or a path that leaves the example's folder is returned as invalid with the reason.
- A case entry that names a file the example does not hold is invalid, not missing.

### 3.6 `standInAdvisoryTransport`

```typescript
standInAdvisoryTransport(records: readonly AdvisoryRecord[]): { readonly transport: AdvisoryTransport; readonly sent: readonly { readonly url: string; readonly method: string; readonly body: string | undefined }[] }
```

**Parameters:**
- `records: readonly AdvisoryRecord[]` — The advisory records an example's advisories.json holds, in the advisory service's own record shape.

**Returns:** `{ transport; sent }` — A transport that answers from the records with no network, and the list of every request it received.

**Postconditions:**
- Answers every coordinate the records name with its matching advisories and every other coordinate with no advisory, in the shape the shipped advisory client expects.
- Never opens a socket; a request to a url other than the advisory service's is answered with a failure and recorded.
- The sent list lets a case prove that no coordinate was sent beyond the example's public ones.

### 3.7 `recordingPatternModel`

```typescript
recordingPatternModel(inner?: PatternModel): { readonly model: PatternModel; readonly prompts: readonly { readonly prompt: string; readonly responseSchema: object }[] }
```

**Parameters:**
- `inner: PatternModel` _(optional)_ — The real model to forward to when the example needs one; absent means the model answers an empty object.

**Returns:** `{ model; prompts }` — A model that records every prompt and schema it is asked and then answers.

**Postconditions:**
- Records before it forwards, so a prompt is kept even when the real model fails.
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

The factories and stand-ins a suite builds an example's audit from, plus the tool check, the optional real model, a temporary folder, a case time limit and a clock. A new type of the acceptance folder; the sc13 sketch does not name it (amendment proposed).

```
interface AcceptanceAvailability { toolAvailable(tool: string): Promise<boolean> }
interface AcceptanceParts { readonly registryFactory: LanguageRegistryFactory; readonly settingsFactory: ReviewSettingsStoreFactory; readonly settlerFactory: PatternSettlerFactory; readonly gathererFactory: GathererFactory; readonly gateProvider: PermissionGateFactoryProvider; readonly advisoryFactory: AdvisoryClientFactory; readonly comparersFactory: VersionComparersFactory; readonly evaluatorFactory: StopEvaluatorFactory; readonly reporterFactory: CoverageReporterFactory; readonly auditRunnerFactory: AuditRunnerFactory; readonly snapshotBuilderFactory: SnapshotBuilderFactory; readonly availability: AcceptanceAvailability; readonly model?: PatternModel | undefined; readonly temporaryParent: string; readonly caseTimeoutMs: number; readonly now: () => number }
```

**Call sites:**
- `src/workflow/language-coverage/registry.ts:19`

### 4.2 `example layout and acceptance.json` — new

An example is a folder holding acceptance.json, a repo folder (the example repository), an optional gap folder (files laid over repo to make a coverage gap) and advisories.json (the stand-in service's records). acceptance.json has schemaVersion 1 and one optional entry per required case: relevance (changes, relevant, notRelevant), reviewIntegration (namedPaths, auditedSubjects), directAudit and transitiveAudit (coordinate, advisoryId), coverageGap (overlay folder, cause, path) and promptCredentials (secrets and whether a prompt is expected). Paths stay inside the example's folder. A missing entry is a missing case; an entry naming an absent file is invalid.

```
interface ExampleManifest { readonly schemaVersion: 1; readonly relevance?: { readonly changes: ChangeSet; readonly relevant: readonly string[]; readonly notRelevant: readonly string[] }; readonly reviewIntegration?: { readonly namedPaths: readonly string[]; readonly auditedSubjects: readonly string[] }; readonly directAudit?: ExpectedAdvisory; readonly transitiveAudit?: ExpectedAdvisory; readonly coverageGap?: { readonly overlay: string; readonly cause: StopCause; readonly path: string }; readonly promptCredentials?: { readonly secrets: readonly string[]; readonly expectsPrompt: boolean } }
interface ExpectedAdvisory { readonly coordinate: Coordinate; readonly advisoryId: string }
type RequiredCaseId = typeof REQUIRED_CASE_IDS[number]
```

**Call sites:**
- `src/workflow/language-coverage/__tests__/fixtures.ts`

### 4.3 `AcceptanceCaseResult.caseId` — invariant-change

The sketch leaves caseId free text. Here it is '<ecosystem>:<caseId>' with a caseId from the required list, or 'layout' for an unusable example, or the single 'no-examples', so a failure always names the example and the case.

```
caseId: `${string}:${RequiredCaseId | 'layout'}` | 'no-examples'
```


### 4.4 `acceptance folder of the language-coverage module` — new

New files under src/workflow/language-coverage/acceptance/: the suite and its factories, the case runners, the example reader, the stand-in transport and recording model, the report renderer and the shipped composition. They are ordinary source files (not test files) because each language epic's tests import them. Nothing in the daemon imports them.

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
| `sc13` | implements | Implements the suite, its factory, the report and fixture types as the HLD sketches them, with run called as run(unit, fixtures) and the factory taking the optional parts (the amendment proposed in the contract step), plus the required case list, the example reader, the stand-in transport, the recording model, the planted-secret check and the report renderer. |
| `sc1` | consumes | Calls the unit's handlers (relevantFiles, isRelevant, inspectTools, generatePatterns through the settler) and registers only the unit under test in a new registry; takes no language decision. |
| `sc2` | consumes | Reads stop causes and ledger entry states when a case compares what the audit recorded with the example's expectation. |
| `sc3` | consumes | Reads each dependency's direct flag and coordinate to prove direct and transitive auditing, and builds the version comparers the advisory client needs. |
| `sc4` | consumes | Gives each example its own empty settings store, so no user setting is read or written. |
| `sc5` | consumes | Builds the permission gate from its provider over the example's settings store; project tooling stays off unless the example's settings turn it on. |
| `sc6` | consumes | Builds the settler over the recording model and reads its settled scopes as the pattern sets the relevance case uses. |
| `sc7` | consumes | Builds the gatherer from its factory for the audit runner; the suite never walks the example itself. |
| `sc8` | consumes | Builds the reporter for the audit and renders case details through its plain-text escaping. |
| `sc9` | consumes | Builds the stop evaluator for the audit; the coverage-gap case reads its stop reasons through the audit outcome. |
| `sc10` | consumes | Builds the advisory client over the suite's own stand-in transport and reads what the transport received. |
| `sc11` | consumes | Makes a real snapshot of the example's git repository with the builder factory for the audit and removes it afterwards. |
| `sc12` | consumes | Builds the audit runner from the composed parts and runs it on the snapshot; the review-integration, audit and gap cases read its outcome. |

## 7. Error paths

**Error cases**

- **A language handler throws, rejects, or returns an answer of the wrong shape while a case runs (relevantFiles, isRelevant, inspectTools, generatePatterns or, through the audit, readGraph).** (recoverable)
  - Detection: Every call into the unit is wrapped in a guard that catches a throw or rejection and checks the shape of the answer against the sc1 type before the case uses it.
  - Response: The case fails with a detail naming the handler and the reason; the other cases of the example still run and the report is not complete.
  - User impact: The language epic sees which handler of which example broke, never a crash of the suite.
- **A handler or the audit never settles.** (recoverable)
  - Detection: Each case races its work against the case time limit (a part, five minutes by default) with a timer that is cleared when the case ends.
  - Response: The case fails with 'timed out after <limit>' naming the case; the abandoned work is not waited for, and the temporary folders of the example are still removed.
  - User impact: A hanging language fails one case with a clear reason and the suite goes on, though an abandoned handler may keep running until the process exits.
- **An example is unusable: its folder is missing, acceptance.json is absent, unreadable, not valid, of an unknown schema version or holds an unknown case key, a path in it leaves the example's folder or names a file the example lacks, or two fixtures name the same ecosystem.** (recoverable)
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
- **The example's temporary setup fails: the temporary folder or the git repository cannot be made, git is not installed, or the snapshot builder refuses or fails.** (recoverable)
  - Detection: The setup step rejects, or the builder rejects with its refusal or failure error.
  - Response: Every case of that example that needs the setup fails with the cause as detail (not skipped, because the machine's tools are what the example declared); what was made is removed.
  - User impact: An infrastructure fault is reported as a failure, never hidden as a pass or a skip.
- **The real model the example needs is configured but fails when a case asks it.** (recoverable)
  - Detection: The inner model rejects or returns nothing usable; the recording model has already kept the prompt.
  - Response: The case fails with the model's error as detail. The suite cannot tell an absent model from a broken one once configured, so it does not skip.
  - User impact: A broken model stops the language being declared complete; the epic fixes the model setup and runs again.
- **The audit runner rejects, or its outcome does not match the example's expectation (stopped when complete was expected, a different advisory id, a dependency with the wrong direct flag, no stop with the stated cause and path).** (recoverable)
  - Detection: The case compares the outcome with the manifest entry and the runner's rejection is caught.
  - Response: The case fails with the expected and the found values as detail.
  - User impact: The language epic sees which expectation was not met.
- **The stand-in advisory transport receives a request for a url that is not the advisory service, or for a coordinate the example does not hold.** (recoverable)
  - Detection: The transport records every request and answers an unknown url with a failure; the case reads the sent list.
  - Response: The audit records the dependency as unavailable and the case fails with the first unexpected request as detail.
  - User impact: A language that makes the audit send something unexpected is caught without any network use.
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
| No fixtures are given. | One failed result 'no-examples'; declaredComplete is false. |
| An example needs a tool (needsTool) that the machine does not have. | Every case of that example except layout is skipped, naming the tool; declaredComplete is false and no case is marked passed. |
| An example needs a model (needsModel) and none is configured. | Its cases that settle patterns are skipped, naming the model; the prompt-credentials case still runs over the recording model alone, since it reads only the prompts the language builds. |
| needsModel is not set, but a case that is not the prompt check asks the model. | That case fails saying the language asked a model the example did not declare it needed. |
| The language builds no prompt for an example whose promptCredentials entry says expectsPrompt is false. | The case passes with a detail saying no prompt was built, as declared; with expectsPrompt true and no prompt it fails, because it proved nothing. |
| Two examples of one language, one passing and one with a skipped case. | Both are reported in full; declaredComplete is false. |
| A case passes on every example but the report holds a skipped case from one example. | Not complete: a skipped case is never counted as passed and nothing excepts it. |
| A gap overlay holding a link or a file no language claims. | The overlay is laid over the repository with links kept as links and never followed; the audit is stopped and the case compares the stop with the stated cause and path. |
| A transitive dependency that the language reads only from a lockfile the example commits. | The transitive-audit case passes when that dependency is matched and not marked direct; if the lockfile were absent the audit would stop and the case would fail with the reason. |
| The same unit run twice over the same examples. | The same results: each run builds new parts and temporary folders and shares nothing with the other. |
| The suite's own tests run with scripted parts that make a case skipped, missing or leaking. | The report shows exactly that status for that case and declaredComplete is false, with no real tool, model or network. |
| A language with more than one ecosystem in its roster. | One example per ecosystem; results are named '<ecosystem>:<caseId>' so a failure names both. |

**Invariants to preserve**

- A language is declared complete only when there is at least one result and every result passed; a skipped or failed result, a missing case, an unusable example or a missing example makes it false, and no setting or argument weakens this. [[c20]]
- A case that needs a tool or a model the machine lacks is reported as skipped and never as passed. [[c6]]
- No credential value, planted or real, is written into a case detail, the rendered report or a log; a leak is named by its index and the prompt number only. [[c32]]
- The suite never reads or writes a user's repository settings or any registered repository, and never opens a network connection: every example runs on its own empty settings store, a temporary git repository and a stand-in advisory transport. [[c6]]
- Model calls and temporary-folder work run one after another, never together, and the suite changes nothing the language-coverage module exports today. [[c32]]

## 8. Test strategy

**Test framework:** `node:test with node:assert/strict, run through the repository's test coordinator and tsx as in src/workflow/language-coverage/__tests__; live tests gated by INSRC_LIVE_TESTS=1 with skip set to a reason string when unset`

**Test levels**

- **unit** — Prove the pure and near-pure pieces: reading and validating an example, the planted-credential check, the recording model, the stand-in transport, the report text and the completeness rule.
  - Subjects: `example-reader.test.ts: a manifest with every entry gives no missing case; one lacking an entry names exactly that case; an absent, unreadable or invalid file, an unknown schema version, an unknown case key, a path leaving the example's folder and an entry naming an absent file are each invalid with the reason`, `stand-ins.test.ts: findPlantedSecrets finds an exact planted value in a prompt and in a response schema, reports its index and the prompt number, finds nothing in clean text, and is pure`, `stand-ins.test.ts: recordingPatternModel keeps every prompt and schema before it forwards, keeps a prompt even when the inner model rejects, and sends nothing anywhere without an inner model`, `stand-ins.test.ts: standInAdvisoryTransport answers a named coordinate with its advisories and an unnamed one with none, records every request, answers an unknown url with a failure and opens no socket`, `report.test.ts: renderAcceptanceReport states the language, whether it is complete, every case with its status and the detail of each failed or skipped case; a skipped case is never worded as passed; the detail text is escaped and holds no planted credential`, `report.test.ts: declaredComplete is true only for a non-empty result list in which every result passed, and false for a skipped, a failed or an empty list`, `report.test.ts: caseId is '<ecosystem>:<caseId>' for a required case, '<ecosystem>:layout' for an unusable example and 'no-examples' for none`
  - Fixtures: `A builder of temporary example folders (acceptance.json, repo, gap, advisories.json) that can omit or corrupt any one part`, `Prompt and schema lists with and without a planted value`
- **integration** — Run the real suite over scripted parts and real temporary git repositories to prove each required case, each status and the completeness rule, with stand-ins only for the neighbours' factories, the tool check and the model.
  - Subjects: `cases.test.ts: relevance passes when relevantFiles returns exactly the listed files and isRelevant answers true and false as listed, and fails naming the extra or missing file`, `cases.test.ts: review-integration passes when the audit is complete with the example's named files in its scope and every listed subject audited, and fails with the found outcome when it is stopped`, `cases.test.ts: direct-audit and transitive-audit pass when the stated dependency is matched with the stated advisory id and has the right direct flag, and fail naming what was found otherwise`, `cases.test.ts: coverage-gap passes when the audit over the repository with the gap overlay is stopped with the stated cause and path, and fails when it completes or stops for another reason`, `cases.test.ts: prompt-credentials passes when every recorded prompt is free of the planted values, fails naming the manifest index and prompt number and never the value when one leaks, fails when no planted value is present in the example's files, and with no prompt passes only when the manifest says none is expected`, `suite.test.ts: a language that passes every case of every example is declared complete`, `suite.test.ts: an example whose tool is missing has every case except layout skipped, naming the tool, and the language is not declared complete`, `suite.test.ts: an example that needs a model when none is configured skips the cases that settle patterns and still runs the prompt-credentials case`, `suite.test.ts: a language asking a model the example did not declare fails that case`, `suite.test.ts: an acceptance.json lacking an entry fails '<ecosystem>:<caseId>' naming the missing case, runs the other entries, and the language is not declared complete`, `suite.test.ts: no fixtures gives 'no-examples' failed and not complete; two fixtures with one ecosystem fail layout`, `suite.test.ts: a unit the registry refuses fails every case of every example with the refusal's parts`, `suite.test.ts: a handler that throws, one that returns the wrong shape and one that never settles each fail their case with the reason and the suite goes on`, `suite.test.ts: a setup failure (no temporary folder, git failing, the builder refusing) fails the cases that need it, removes what was made, and is never a skip or a pass`, `suite.test.ts: each example gets its own registry, empty settings store, recording model, stand-in transport and temporary folders; nothing of the user's settings or the network is touched and two runs give equal results`, `suite.test.ts: a second stand-in language with its own examples runs through the same suite module with no change to it, with examples as its only input`, `suite.test.ts: examples, cases and model calls run one after another`
  - Fixtures: `A stand-in LanguageUnit factory from src/workflow/language-coverage/__tests__/fixtures.ts with scripted handlers (relevance answers, graph outcomes, a prompt that does or does not hold a secret, a throw, a hang)`, `A scripted AcceptanceParts whose factories return stand-in registry, settings, settler, gatherer, gate, advisory client, evaluator, reporter, audit runner and snapshot builder with scripted outcomes`, `A real temporary git repository builder with committed files and an overlay, with git configuration isolated from the machine's`, `A scripted availability check and a scripted real model that answers or rejects`, `A fake clock and a short case time limit`
- **contract** — Pin the exported shapes and the rules language epics rely on.
  - Subjects: `acceptance.typecheck.ts (type fixture): AcceptanceFixture, AcceptanceCaseResult, AcceptanceReport and AcceptanceSuite match the sc13 sketch with run(unit, fixtures); AcceptanceSuiteFactory.create takes optional AcceptanceParts; a caller passing no parts compiles`, `REQUIRED_CASE_IDS is exactly relevance, review-integration, direct-audit, transitive-audit, coverage-gap and prompt-credentials, in that order`, `shippedAcceptanceSuite takes no argument and is the only module of the acceptance folder that names a neighbouring Story's export`, `The suite and its files are imported by no daemon, workflow or MCP module, and the module's existing exports and tests are unchanged`
- **live** — Run the shipped suite once for real on this machine, with INSRC_LIVE_TESTS=1.
  - Subjects: `suite.live.test.ts: the shipped suite over a stand-in language and a small committed example, with the real git, snapshot builder, settings store, gatherer, stop evaluator, reporter and audit runner and the stand-in advisory transport, passes every case and is declared complete`, `suite.live.test.ts: the same run with a real model configured for pattern generation passes the prompt-credentials case and records every prompt, or is skipped with the reason when no model is configured`
  - Fixtures: `A stand-in language unit and a small example folder committed in the repository's test fixtures`, `A machine with git; a configured pattern model for the second subject`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac58` | `cases.test.ts: relevance passes when relevantFiles returns exactly the listed files and isRelevant answers true and false as listed, and fails naming the extra or missing file`, `cases.test.ts: review-integration passes when the audit is complete with the example's named files in its scope and every listed subject audited, and fails with the found outcome when it is stopped`, `cases.test.ts: direct-audit and transitive-audit pass when the stated dependency is matched with the stated advisory id and has the right direct flag, and fail naming what was found otherwise`, `cases.test.ts: coverage-gap passes when the audit over the repository with the gap overlay is stopped with the stated cause and path, and fails when it completes or stops for another reason`, `suite.test.ts: a language that passes every case of every example is declared complete`, `suite.test.ts: a handler that throws, one that returns the wrong shape and one that never settles each fail their case with the reason and the suite goes on` |
| `ac59` | `suite.test.ts: an example whose tool is missing has every case except layout skipped, naming the tool, and the language is not declared complete`, `suite.test.ts: an example that needs a model when none is configured skips the cases that settle patterns and still runs the prompt-credentials case`, `report.test.ts: renderAcceptanceReport states the language, whether it is complete, every case with its status and the detail of each failed or skipped case; a skipped case is never worded as passed; the detail text is escaped and holds no planted credential`, `report.test.ts: declaredComplete is true only for a non-empty result list in which every result passed, and false for a skipped, a failed or an empty list` |
| `ac60` | `example-reader.test.ts: a manifest with every entry gives no missing case; one lacking an entry names exactly that case; an absent, unreadable or invalid file, an unknown schema version, an unknown case key, a path leaving the example's folder and an entry naming an absent file are each invalid with the reason`, `suite.test.ts: an acceptance.json lacking an entry fails '<ecosystem>:<caseId>' naming the missing case, runs the other entries, and the language is not declared complete`, `suite.test.ts: no fixtures gives 'no-examples' failed and not complete; two fixtures with one ecosystem fail layout` |
| `ac61` | `cases.test.ts: prompt-credentials passes when every recorded prompt is free of the planted values, fails naming the manifest index and prompt number and never the value when one leaks, fails when no planted value is present in the example's files, and with no prompt passes only when the manifest says none is expected`, `stand-ins.test.ts: findPlantedSecrets finds an exact planted value in a prompt and in a response schema, reports its index and the prompt number, finds nothing in clean text, and is pure`, `stand-ins.test.ts: recordingPatternModel keeps every prompt and schema before it forwards, keeps a prompt even when the inner model rejects, and sends nothing anywhere without an inner model`, `suite.live.test.ts: the same run with a real model configured for pattern generation passes the prompt-credentials case and records every prompt, or is skipped with the reason when no model is configured` |
| `ac72` | `suite.test.ts: a second stand-in language with its own examples runs through the same suite module with no change to it, with examples as its only input`, `acceptance.typecheck.ts (type fixture): AcceptanceFixture, AcceptanceCaseResult, AcceptanceReport and AcceptanceSuite match the sc13 sketch with run(unit, fixtures); AcceptanceSuiteFactory.create takes optional AcceptanceParts; a caller passing no parts compiles`, `suite.live.test.ts: the shipped suite over a stand-in language and a small committed example, with the real git, snapshot builder, settings store, gatherer, stop evaluator, reporter and audit runner and the stand-in advisory transport, passes every case and is declared complete` |

## 9. Migration

**State before:** The language-coverage module holds the draft language description, its registry (an empty shipped list at src/workflow/language-coverage/registry.ts:19) and its test units, with tests in src/workflow/language-coverage/__tests__ run by node:test through the repository's test coordinator; __tests__/fixtures.ts builds a stand-in unit. Nothing outside the module imports it and no acceptance suite exists. Live tests elsewhere in the repository are skipped with a reason when INSRC_LIVE_TESTS is not 1, which is the only signal a run gives about a missing service. A language epic therefore has no shared way to prove a language is supported, no required case list, no example layout and no check that a generation prompt holds no credential.

**State after:** A new acceptance folder of the language-coverage module holds the shared suite. A language epic calls shippedAcceptanceSuite().run(unit, fixtures) with its unit and one example folder per ecosystem of its roster, and gets a report with one result per required case of every example, named '<ecosystem>:<caseId>', each passed, failed or skipped, and declaredComplete, which is true only when every result passed. Each example is a folder with acceptance.json, a repo folder, an optional gap overlay and advisories.json. The suite builds each example's isolated audit from the neighbouring Stories' factories with its own stand-in advisory transport and recording model, so no settings, repository or network is touched. A rendered report text is attached to the epic's approvals. Nothing in the daemon, the workflow or the MCP server imports the suite; the module's existing exports and tests are unchanged.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the example reader, the example manifest types and the required case list as new files of a new acceptance folder, with their unit tests. Nothing imports them yet. — ↩ rollbackable
2. Add the stand-in advisory transport, the recording pattern model and the planted-credential check, with their unit tests. — ↩ rollbackable
3. Add the report text renderer and the completeness rule, with their unit tests. — ↩ rollbackable
4. Add the six case runners and the suite with its factory over the AcceptanceParts type, with the integration tests over scripted parts and real temporary git repositories, and the type fixture that pins the sc13 shapes. — ↩ rollbackable
5. Add the shipped composition as the one module that names the neighbouring Stories' exports and the stand-in language example used by the suite's own live test; wire each neighbour's export when that Story is built. — ↩ rollbackable
6. Run the live test (INSRC_LIVE_TESTS=1) once on this machine and record the dated result in the program's plan documents. — ↩ rollbackable

**Backward compat:** Purely additive. New files and tests are added to the language-coverage module; no existing exported name, type, behaviour or test changes, and nothing outside the module imports the suite, so no caller is affected. The sc13 contract is reshaped by the proposed amendment (the suite is made with optional parts and run takes the unit and the examples), and no Story consumes sc13 yet. A language epic's own tests are the first callers and must supply only their unit and their example folders. The suite's neighbours are consumed through the factories their Stories export, so it can be built and tested with scripted parts before they exist, and only the shipped composition waits for them. Reverting the change removes the suite and its fixtures and leaves every language and review untouched.

## 10. Alternatives considered

### 10.1 a1: Sketch as written: the caller supplies the audit parts

run(unit, fixtures, parts: AuditRunnerParts) exactly as sc13 sketches it; the caller builds the parts and the suite only exports helpers.

Keep sc13 unchanged. A language epic builds an AuditRunnerParts value itself: a registry holding its unit, an isolated settings store, a settler made with a model, an advisory client made over the suite's exported stand-in transport, and the shipped gatherer, gate, evaluator and reporter. The suite exports the stand-in transport and a recording model as helpers, checks that parts.registry holds exactly the unit under test, and runs each case through AuditRunnerFactory.create(parts). An example is a folder with one sub-folder per required case under cases/<caseId>/, each holding the files the case needs and an expect.json; a missing sub-folder is a missing case. The credential check calls the unit's inspectTools and generatePatterns directly with a recording model, since the settler inside parts cannot be wrapped.

**Rejected because:** It is partial on ac58, ac61 and ac72 and partial on sc4, sc6 and sc10: a caller-built AuditRunnerParts holds a settler that already owns its model and an advisory client that already owns its transport, so the suite cannot isolate an example from the user's settings, see the prompts the framework's path sends, or use its own stand-in transport, and every language epic would repeat the composition.

### 10.2 a2: Amend sc13: the caller passes the shipped factories and the suite builds the parts

run(unit, fixtures, parts: AcceptanceParts) where AcceptanceParts is a bundle of the shipped factories; the suite composes an isolated AuditRunnerParts for each example.

Amend sc13 so the third argument is AcceptanceParts, a bundle of the factories each neighbouring Story exports (registry, settings store, settler, gatherer, permission gate, advisory client, comparers, evaluator, reporter, audit runner) plus an availability check for tools and a model. For each example the suite makes a new registry holding only the unit, an in-memory settings store, a settler over a recording model, an advisory client over its own stand-in transport and an audit runner from them. An example is one acceptance.json at its root that lists each required case with its inputs and expected results and names the planted credentials; the suite reads it, reports a missing case by name and runs each case on the composed parts. The credential check reads every prompt the recording model saw while the real settler ran.

**Rejected because:** It is partial on ac72 because the language epic still passes the whole factory bundle, which is wiring beyond its own examples, and it makes the same amendment to sc13 as a3 while adding a burden a3 removes.

### 10.3 a3: Amend sc13: the suite takes the shipped factories itself and tests get a parts override — **CHOSEN**

run(unit, fixtures) with the shipped composition built inside the suite, as shippedAuditRunner is; a second constructor takes stand-in parts so the suite's own failures can be tested.

Amend sc13 to AcceptanceSuite.run(unit, fixtures) and AcceptanceSuiteFactory.create(parts?: AcceptanceParts). With no argument the suite uses the shipped factory of every neighbouring Story, composed in one module that is the only place their export names appear, as shippedAuditRunner does in the audit design; with an argument the suite uses the stand-ins it is given, so its own negative behaviour (a skipped case, a missing case, a credential in a prompt) is tested with scripted parts. Per example it builds the same isolated parts as a2. The example layout is a2's single acceptance.json. A language epic therefore calls shippedAcceptanceSuite().run(unit, fixtures) with its own examples and nothing else.

## 11. References

- **[[c6]]** `doc` `docs/standalone/complete-language-coverage-across-reviews-E20261202ce5d9546/SPEC.md:13` — "Unsupported ecosystems or unresolved coverage gaps stop the review."
- **[[c20]]** `doc` `docs/plans/language-coverage-decisions.md:77` — "18. A language is declared complete only when every acceptance case passed and none was"
- **[[c32]]** `doc` `docs/plans/language-coverage-decisions.md:235` — "37. **Each language builds its own generation prompt:** the language handler works out from the"
- **[[c90]]** `code` `src/workflow/language-coverage/registry.ts:19` — "export const SHIPPED_LANGUAGE_UNITS: readonly LanguageUnit[] = Object.freeze([]);"
- **[[c91]]** `code` `src/daemon/__tests__/model-check-vibe-live.test.ts:31` — "const LIVE = process.env['INSRC_LIVE_TESTS'] === '1';"
- **[[c92]]** `code` `src/workflow/language-coverage/__tests__/fixtures.ts:29` — "export function validUnit(changes: Partial<LanguageDescriptor> = {}, hooks: LanguageHooks = stubHooks()): LanguageUnit {"
- **[[c93]]** `doc` `docs/epics/language-owned-coverage-foundation-reviews-E20261205ceb5eb0d/HLD.md:369` — "### 5.13 sc13: Shared acceptance suite"

## 12. Open questions

- HLD amendment and wording back-flow (not applied): the contract step proposes one additive sc13 amendment, AcceptanceSuiteFactory.create(parts?: AcceptanceParts). The HLD sketch of AcceptanceSuite.run still shows a third argument, parts: AuditRunnerParts, which this design no longer reads; the sketch needs that argument removed, and no amendment type removes it cleanly, so it is raised here. No Story consumes sc13 yet.
- Decided in this design and open to change: a prompt-credentials entry states expectsPrompt. A language that never builds a prompt for an example passes only when the example says none is expected, so the check can never pass having proved nothing. The HLD does not state this.
- Decided in this design and open to change: a real model that is configured but fails makes its case fail, not skip, because the suite cannot tell an absent model from a broken one.
- The suite cannot know a language's pinned roster, so it reports on the examples it is given; each language epic's own test must assert that its examples' ecosystems equal its pinned roster (k12). Whether run should take the roster is open.
- The isolated settings store: sc4 gives only the interface and the daemon-file store. If Story s1 exports no isolated store, the suite needs its own small in-memory one, which would repeat Story s1's change rules; to settle at the build of s1 and s10.
- The stand-in advisory transport answers in the request shape the shipped advisory client of Story s7 sends; the exact shape is settled at s7's build, using its recording transport.
- The factory export names of the neighbouring Stories (registry, settings, settler, gatherer, permission gate, advisory client, comparers, evaluator, reporter, audit runner, snapshot builder) are fixed when those Stories are built; only shippedAcceptanceSuite names them and wiring is a one-line change each.
- One live run on one platform is enough (decision 18): the suite's own live test runs once here; each language epic records its own dated run in its approvals.
- Loose invariant citations: the five invariants cite the HLD assumptions c20, c6 and c32 because the step schema takes only a cN id; several match them loosely.
- Self-audit gaps (partial): cd1 (new names that appear in no HLD sketch), dm1 (the cited call sites come from the module's neighbours, not from this run's bundles), ep3 (invariants cite assumptions, not bundles), alt2 (Epic constraints are scored through the acceptance criteria), sbdry3 (run's signature departs from the HLD sketch, raised as an amendment) and sbdry5 (the isolated settings store and the transport's request shape depend on Stories s1 and s7).
