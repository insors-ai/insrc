<!-- insrc:artifact HLD-56dbacf7c5b20de4 -->

# HLD: shared-language-coverage-foundation-reviews

## Summary

**Tracker:** [insors-ai/insrc#484](https://github.com/insors-ai/insrc/issues/484)

Each language is registered as one unit with a data descriptor for what is declarative and hooks for what is not. A shared core walks the whole repository, runs every unit that claims part of it, names known ecosystems nobody claims, and records every outcome and its cause in one coverage ledger that both the report and the stop decision read. One audit built on that ledger is the security review's only dependency audit: it covers only languages added this way and stops the review when coverage is missing.

## Contents

1. [Problem context](#1-problem-context)
2. [Framework summary](#2-framework-summary)
3. [Architecture shape](#3-architecture-shape)
4. [Diagrams](#4-diagrams)
5. [Shared contracts](#5-shared-contracts)
6. [Story boundaries](#6-story-boundaries)
7. [Non-functional targets](#7-non-functional-targets)
8. [Rollout](#8-rollout)
9. [Alternatives considered](#9-alternatives-considered)
10. [References](#10-references)

## 1. Problem context

> See **DEF-56dbacf7c5b20de4** § 1. Problem

## 2. Framework summary

A language is registered as a LanguageUnit: a validated data descriptor plus typed behaviour hooks. A shared core, not any language, owns the catalogue of known ecosystem markers, gathering (one walk of the whole repository in which every claiming unit runs, with no precedence), the coverage ledger whose every non-audited entry records its cause and what would resolve it, the coverage report, the stop decision, the public-only advisory client and the per-repo permission for running project tooling. One audit runner joins gathering, advisory lookup, the ledger, the report and the stop decision, and the security review step handler calls it as the review's only dependency audit: the previous collector is not called or wrapped, so an ecosystem with no unit, npm, pip-family and cargo included, stops the review. From its first release a stop returns no findings and no clean verdict, with no flag to turn that off. The build gate, the package tool and the analyzer read the descriptor data through one contents query and keep their present behaviour for languages not yet described.

## 3. Architecture shape

Core layers. (1) A language registry holds LanguageUnits and refuses a unit whose descriptor fails its schema or disagrees with its hooks. A marker catalogue, data owned beside it, names ecosystems the core can detect whether or not a unit claims them. (2) A gatherer walks the whole repository once, never following links, asks every unit which projects it claims, runs each project's graph hook within the time limit its descriptor declares, and returns each unit's run and dependencies, the files read, and a coverage ledger: an entry for every failure, refusal, unreadable folder and unclaimed ecosystem marker, and a plain list of other unclaimed files. It can also claim without running any hook. (3) Reporting and deciding both read the same ledger: the report groups every entry under exactly one heading, and the stop decision turns entries that carry a stopping cause, and unclaimed files the repository's setting declares required, into named stops; declared limits never stop. (4) Two services sit beside the gatherer: the advisory client, which classifies each dependency by provenance and sends only public-registry coordinates, and the permission gate, which supplies a tooling session only for a repository whose owner allowed it; a default provider that refuses everything keeps the core hermetic until then. (5) The audit runner assembles them: it pins a content identity over the review targets and the files the audit reads, gathers, looks up advisories per project, merges every outcome into the ledger, reports and decides. The security review step handler (src/workflow/security-review/handle-security-review-step.ts) calls it where it calls the previous collector today; a stop runs no review round, and a complete audit gives the review rounds the identity they re-verify, the matched advisories and the coverage section. Every type a contract sketch names is defined in a contract owned by that Story or by an ancestor of it in the Define's Story graph, or is an existing repository type it names as existing.

## 4. Diagrams

- [ER model](./er-model.html)
- [Sequence diagram](./sequence-diagram.html)

## 5. Shared contracts

### 5.1 sc1: LanguageUnit contract

**Owner Story:** `s1`
**Consumed by:** `s2`, `s4`, `s5`, `s6`, `s7`, `s9`, `s8`

**Purpose:** The one registered description of a language and the base types later Stories share: the claimed project, the read-only file view, the tooling session types and the unreadable-setting marker. The descriptor declares skip directory names and, per project kind, how its graph is established and how long that may take.

**Interface sketch (type-level):**

```
interface LanguageDescriptor {
  readonly languageId: string;
  readonly schemaVersion: number;
  readonly claims: readonly ClaimRule[];
  readonly skipDirectoryNames: readonly string[];   // directory NAMES, never paths
  readonly projects: readonly ProjectKindDescriptor[];
  readonly testFileNaming: readonly string[];       // regular-expression sources
  readonly typecheckCommand: readonly string[] | null;
  readonly testCommand: readonly string[] | null;
  readonly resultFormat: 'tap' | 'exit-code';
  readonly versionScheme: VersionSchemeId;          // sc3, same owner
}
interface ClaimRule { readonly fileName: string; readonly kind: 'manifest' | 'lockfile'; readonly projectKind: string }
interface ProjectKindDescriptor {
  readonly projectKind: string;
  readonly graphSource: 'files' | 'tooling';
  readonly auditable: boolean;                     // false = recognised but not audited
  readonly graphTimeoutMs: number;                 // how long establishing the graph may take
}
interface ClaimedProject { readonly languageId: string; readonly projectKind: string; readonly directory: string; readonly manifests: readonly string[]; readonly lockfiles: readonly string[] }
interface RepositoryFiles { list(directory: string): readonly string[]; read(path: string): Promise<string> }   // repository-relative, read-only
interface LanguageHooks {
  readGraph?(project: ClaimedProject, files: RepositoryFiles): Promise<GraphOutcome>;   // GraphOutcome: sc3
  resolveWithTooling?(project: ClaimedProject, session: ToolingSession): Promise<GraphOutcome>;
  compareVersions?(a: string, b: string): VersionOrder;   // only when versionScheme is 'custom'
}
interface LanguageUnit { readonly descriptor: LanguageDescriptor; readonly hooks: LanguageHooks }
interface RegistrationRefusal { readonly languageId: string; readonly missing: readonly string[]; readonly inconsistent: readonly string[] }
type RegistrationOutcome = { readonly registered: true; readonly languageId: string } | { readonly registered: false; readonly refusal: RegistrationRefusal };
interface LanguageRegistry { register(unit: LanguageUnit): RegistrationOutcome; units(): readonly LanguageUnit[] }
interface ToolingRequest { readonly program: string; readonly args: readonly string[]; readonly timeoutMs: number }
interface ToolingResult { readonly exitCode: number | null; readonly stdout: string; readonly stderr: string; readonly timedOut: boolean }
interface ToolingSession { readonly workspace: string; run(request: ToolingRequest): Promise<ToolingResult>; close(): Promise<{ readonly checkoutUnchanged: boolean }> }
interface ToolingRefusal { readonly reason: 'permission-off' | 'setting-unreadable' | 'unavailable'; readonly detail: string }
interface ToolingSessionProvider { sessionFor(project: ClaimedProject): Promise<ToolingSession | ToolingRefusal> }
interface SettingUnreadable { readonly unreadable: true; readonly detail: string }   // never treated as empty or as a default
```

**Assumptions cited:** [[c3]] [[c5]]

### 5.2 sc2: Coverage ledger vocabulary

**Owner Story:** `s1`
**Consumed by:** `s2`, `s3`, `s4`, `s5`, `s9`, `s8`

**Purpose:** The one set of states and causes every outcome is recorded in. Every entry that is not audited records its cause and what would resolve it, so the report and the stop decision read the same facts and nothing has to be inferred from text.

**Interface sketch (type-level):**

```
type CoverageCause =
  | 'ecosystem-unrecognised' | 'ecosystem-not-audited'
  | 'graph-not-established' | 'unit-failed' | 'walk-incomplete' | 'tooling-refused'
  | 'advisory-unavailable' | 'version-uncomparable'
  | 'declared-limit';
type NotCheckedReason = 'source-not-accessible' | 'git-url' | 'tarball-url' | 'undeclared-proxy' | 'source-undetermined';
interface EntryBase { readonly languageId: string | null; readonly path: string; readonly subject: string }   // subject: project, ecosystem or coordinate
type CoverageEntry =
  | (EntryBase & { readonly state: 'audited' | 'in-repository' })
  | (EntryBase & { readonly state: 'recognised-not-audited' | 'not-recognised' | 'not-checked' | 'unavailable' | 'refused' | 'failed'; readonly cause: CoverageCause; readonly notCheckedReason?: NotCheckedReason; readonly detail: string; readonly toResolve: string });
interface CoverageLedger {
  readonly entries: readonly CoverageEntry[];
  readonly unclaimedFiles: readonly string[];      // files no unit claims and no catalogue marker names
}
```

**Assumptions cited:** [[c5]] [[c7]]

### 5.3 sc3: Coordinate, provenance, graph and version model

**Owner Story:** `s1`
**Consumed by:** `s2`, `s5`, `s9`, `s8`

**Purpose:** How a resolved dependency is identified and where it came from, what a graph hook returns, and how versions are compared for a unit, including the answer 'uncomparable'.

**Interface sketch (type-level):**

```
type SourceKind = 'public-registry' | 'declared-mirror' | 'other-registry' | 'git-url' | 'tarball-url' | 'local-path' | 'workspace' | 'undetermined';
type VersionSchemeId = 'semver' | 'pep440' | 'go-module' | 'maven' | 'nuget' | 'gem' | 'custom';
interface Coordinate { readonly ecosystem: string; readonly name: string; readonly version: string }
interface ResolvedDependency { readonly coordinate: Coordinate; readonly direct: boolean; readonly source: SourceKind; readonly registryHost?: string }
interface GraphOutcome { readonly established: boolean; readonly dependencies: readonly ResolvedDependency[]; readonly reason?: string }   // reason required when not established
type VersionOrder = 'less' | 'equal' | 'greater' | 'uncomparable';
interface VersionComparers { comparerFor(unit: LanguageUnit): (a: string, b: string) => VersionOrder }   // LanguageUnit: sc1, same owner
```

**Assumptions cited:** [[c7]]

### 5.4 sc4: Known-ecosystem marker catalogue

**Owner Story:** `s1`
**Consumed by:** `s2`, `s9`, `s8`

**Purpose:** The maintained list of files that show an ecosystem is present, so one that no unit claims is named with its location and what would make it supported, and an unclaimed file that is not a marker is not mistaken for an ecosystem. An ecosystem missing from the list goes undetected, and the catalogue states that limit.

**Interface sketch (type-level):**

```
interface EcosystemMarker { readonly ecosystem: string; readonly fileNamePattern: string; readonly toSupport: string }
interface MarkerCatalogue { readonly version: number; readonly knownLimit: string; match(fileName: string): readonly EcosystemMarker[] }
```

**Assumptions cited:** [[c7]]

### 5.5 sc5: Gathering contract

**Owner Story:** `s2`
**Consumed by:** `s7`, `s9`, `s8`

**Purpose:** How the whole repository is claimed and run: every claiming unit runs, no order decides anything, a failed or over-time unit is recorded against its language, the files read are reported, and claiming can be asked for without running any hook. Gathering takes no review targets: coverage always spans the whole repository.

**Interface sketch (type-level):**

```
interface ProjectGraph { readonly project: ClaimedProject; readonly dependencies: readonly ResolvedDependency[] }
interface UnitRun { readonly languageId: string; readonly projects: readonly ClaimedProject[]; readonly graphs: readonly ProjectGraph[]; readonly outcome: 'completed' | 'failed' | 'could-not-run'; readonly failure?: string }
interface ClaimResult { readonly projects: readonly ClaimedProject[]; readonly ledger: CoverageLedger }
interface GatherResult { readonly units: readonly UnitRun[]; readonly ledger: CoverageLedger; readonly filesRead: readonly string[] }   // units sorted by languageId
interface Gatherer { claim(repoPath: string): Promise<ClaimResult>; gather(repoPath: string): Promise<GatherResult> }
interface GathererFactory { create(parts: { readonly registry: LanguageRegistry; readonly catalogue: MarkerCatalogue; readonly tooling: ToolingSessionProvider }): Gatherer }
```

**Assumptions cited:** [[c5]]

### 5.6 sc6: Coverage report

**Owner Story:** `s3`
**Consumed by:** `s9`, `s8`

**Purpose:** The single report section built from a coverage ledger: every entry under exactly one heading, each non-audited entry with its cause, and an explicit line when everything was audited.

**Interface sketch (type-level):**

```
type CoverageHeading = 'audited' | 'in-repository' | 'recognised-not-audited' | 'not-recognised' | 'not-checked' | 'unavailable' | 'refused' | 'failed';
interface CoverageSection { readonly allAudited: boolean; readonly groups: readonly { readonly heading: CoverageHeading; readonly entries: readonly CoverageEntry[] }[]; readonly unclaimedFiles: readonly string[] }
interface CoverageReporter { build(ledger: CoverageLedger): CoverageSection; render(section: CoverageSection): string }
```

**Assumptions cited:** [[c5]]

### 5.7 sc7: Stop decision and required coverage

**Owner Story:** `s4`
**Consumed by:** `s9`, `s8`

**Purpose:** The one rule that turns a coverage ledger into complete or a named stop, and the per-repo setting that declares which otherwise unclaimed files are required coverage (empty by default). Only declared limits do not stop.

**Interface sketch (type-level):**

```
interface RequiredCoverageSetting { readonly paths: readonly string[] }   // repository-relative path globs; default []
interface RequiredCoverageSettingReader { read(repoPath: string): RequiredCoverageSetting | SettingUnreadable }
type StopCause = Exclude<CoverageCause, 'declared-limit'> | 'required-coverage-missing' | 'setting-unreadable';
interface StopReason { readonly cause: StopCause; readonly subject: string; readonly path: string; readonly missing: string; readonly toResolve: string }
type CoverageDecision = { readonly kind: 'complete'; readonly limits: readonly CoverageEntry[] } | { readonly kind: 'stopped'; readonly stops: readonly StopReason[] };
interface StopEvaluator { evaluate(ledger: CoverageLedger, setting: RequiredCoverageSetting | SettingUnreadable): CoverageDecision }
```

**Assumptions cited:** [[c6]]

### 5.8 sc8: Advisory client and mirror declarations

**Owner Story:** `s5`
**Consumed by:** `s9`, `s8`

**Purpose:** The one path advisories are looked up through: it classifies every dependency by provenance, sends only public-registry coordinates, and gives every dependency exactly one outcome, naming where each match was answered. It also reads which registry hosts a repository declares to be public mirrors.

**Interface sketch (type-level):**

```
interface AdvisoryMatch { readonly advisoryId: string; readonly affectedRange: string; readonly severity: string; readonly advisoryDestination: string }
type AdvisoryOutcome =
  | { readonly kind: 'matched'; readonly matches: readonly AdvisoryMatch[] }
  | { readonly kind: 'clean' }
  | { readonly kind: 'in-repository' }                                  // workspace and local-path sources
  | { readonly kind: 'not-checked'; readonly reason: NotCheckedReason }
  | { readonly kind: 'unavailable'; readonly detail: string }
  | { readonly kind: 'version-uncomparable'; readonly detail: string };
interface AdvisoryResult { readonly dependency: ResolvedDependency; readonly outcome: AdvisoryOutcome }
interface MirrorDeclaration { readonly registryHost: string; readonly mirrorOf: 'public-registry' }
interface MirrorDeclarationReader { read(repoPath: string): readonly MirrorDeclaration[] | SettingUnreadable }
interface AdvisoryClient { lookup(unit: LanguageUnit, dependencies: readonly ResolvedDependency[], mirrors: readonly MirrorDeclaration[]): Promise<readonly AdvisoryResult[]> }
```

**Assumptions cited:** [[c7]]

### 5.9 sc9: Tooling permission gate

**Owner Story:** `s6`
**Consumed by:** `s9`, `s8`

**Purpose:** The per-repo permission, off by default, and the way to obtain a tooling session provider for one repository; without permission, or when the setting cannot be read, every request is refused.

**Interface sketch (type-level):**

```
interface ResolutionPermissionSetting { readonly allowProjectTooling: boolean }   // default false, per registered repository
interface PermissionGate extends ToolingSessionProvider { readonly setting: ResolutionPermissionSetting | SettingUnreadable }
interface PermissionGateFactory { forRepo(repoPath: string): PermissionGate }
```

**Assumptions cited:** [[c9]]

### 5.10 sc10: Repository contents query

**Owner Story:** `s7`
**Consumed by:** `s8`

**Purpose:** The one question the package tool, the build gate and the analyzer ask about described languages: which languages and projects a repository holds and what their test naming and commands are, answered by claiming only, without running any hook. The security review gets the same claims through gathering.

**Interface sketch (type-level):**

```
interface RepositoryContents {
  readonly projects: readonly ClaimedProject[];
  readonly testFilePatterns: readonly { readonly languageId: string; readonly pattern: string }[];
  readonly commands: readonly { readonly languageId: string; readonly directory: string; readonly typecheck: readonly string[] | null; readonly test: readonly string[] | null; readonly resultFormat: 'tap' | 'exit-code' }[];
}
interface RepositoryContentsQuery { contentsOf(repoPath: string, scope: 'root-only' | 'whole-repository'): Promise<RepositoryContents> }
```

**Assumptions cited:** [[c3]] [[c5]]

### 5.11 sc11: Audit runner

**Owner Story:** `s9`
**Consumed by:** `s8`

**Purpose:** The security review's only dependency audit. It pins a content identity, gathers the whole repository, looks up advisories per project, merges every outcome into the ledger, reports and decides. A complete result gives the review rounds the identity they re-verify, the advisory results and the coverage; a stop carries no findings and no clean verdict.

**Interface sketch (type-level):**

```
// ReviewTargets is an existing repository type
interface AuditRequest { readonly repoPath: string; readonly targets: ReviewTargets }
interface AuditIdentity { readonly value: string; readonly stable: boolean; readonly over: ReviewTargets }   // review targets plus the files the audit read
type AuditOutcome =
  | { readonly kind: 'complete'; readonly identity: AuditIdentity; readonly coverage: CoverageSection; readonly advisories: readonly AdvisoryResult[]; readonly limits: readonly CoverageEntry[] }
  | { readonly kind: 'stopped'; readonly coverage: CoverageSection; readonly stops: readonly StopReason[] };
interface AuditRunner { run(request: AuditRequest): Promise<AuditOutcome> }
interface AuditRunnerParts {
  readonly registry: LanguageRegistry; readonly catalogue: MarkerCatalogue; readonly gatherers: GathererFactory; readonly gates: PermissionGateFactory;
  readonly advisories: AdvisoryClient; readonly mirrors: MirrorDeclarationReader;
  readonly requiredCoverage: RequiredCoverageSettingReader; readonly evaluator: StopEvaluator; readonly reporter: CoverageReporter;
}
interface AuditRunnerFactory { create(parts: AuditRunnerParts): AuditRunner }
```

**Assumptions cited:** [[c5]] [[c6]] [[c7]] [[c9]] [[c17]]

### 5.12 sc12: Shared acceptance suite

**Owner Story:** `s8`

**Purpose:** The one set of cases each language epic runs against its own fixtures to prove detection, review integration through the audit runner, direct and transitive auditing and stopping on a gap, with skipped cases reported as skipped.

**Interface sketch (type-level):**

```
interface AcceptanceFixture { readonly ecosystem: string; readonly repositoryRoot: string; readonly needsTool?: string }
interface AcceptanceCaseResult { readonly caseId: string; readonly status: 'passed' | 'failed' | 'skipped'; readonly detail: string }
interface AcceptanceReport { readonly languageId: string; readonly results: readonly AcceptanceCaseResult[]; readonly declaredComplete: boolean }
interface AcceptanceSuite { run(unit: LanguageUnit, fixtures: readonly AcceptanceFixture[], parts: AuditRunnerParts): Promise<AcceptanceReport> }
```

**Assumptions cited:** [[c5]]

## 6. Story boundaries

### 6.1 Story STORY-56dbacf7c5b20de4-s1

**Owns:** `sc1`, `sc2`, `sc3`, `sc4`

The descriptor schema and its checker, the registry's storage and refusal messages, the schema-version rule, the default tooling session provider that refuses everything, the named version schemes behind VersionComparers, the contents and versioning of the marker catalogue, and the draft Gradle and Go units used in tests to check the schema before it is frozen.

### 6.2 Story STORY-56dbacf7c5b20de4-s2

**Owns:** `sc5`
**Depends on:** `sc1`, `sc2`, `sc3`, `sc4`

How the walk visits the repository (skip directory names, links not followed, depth bound, unreadable folders recorded), how claims are attributed, how a hook is guarded and abandoned at its declared time limit and its session closed, how a changed checkout is recorded as a failure, how files read are tracked, and the sort that makes registration order irrelevant.

### 6.3 Story STORY-56dbacf7c5b20de4-s3

**Owns:** `sc6`
**Depends on:** `sc2`

The rules that put each entry under exactly one heading, heading wording, the explicit all-audited line and the rendered text. It reads only the ledger.

### 6.4 Story STORY-56dbacf7c5b20de4-s4

**Owns:** `sc7`
**Depends on:** `sc1`, `sc2`

The definition of which causes stop and which are limits, the wording of what is missing, how the required-coverage setting is stored in the repository's entry, validated and read, and the refusal to treat an unreadable setting as empty. It only decides: it calls no gatherer or service and is wired into no review.

### 6.5 Story STORY-56dbacf7c5b20de4-s5

**Owns:** `sc8`
**Depends on:** `sc1`, `sc2`, `sc3`

The advisory service choice and batching, the provenance-to-outcome rules, how mirror declarations are stored and read, matching a version against an affected range with the unit's comparer, and the retry and timeout behaviour that makes a lookup unavailable.

### 6.6 Story STORY-56dbacf7c5b20de4-s6

**Owns:** `sc9`
**Depends on:** `sc1`

The permission setting and its default, the isolated runner behind a session (private workspace, read-only checkout, environment), the check that the checkout is unchanged on close, and the guidance that tells the user how to enable permission.

### 6.7 Story STORY-56dbacf7c5b20de4-s7

**Owns:** `sc10`
**Depends on:** `sc1`, `sc5`

How the build gate, the package tool and the analyzer are switched to the contents query for described languages while keeping their present paths for npm, pip-family and cargo until each is migrated, characterization tests that pin those paths, and tests that show the contents query and gathering give the same claims for a described language.

### 6.8 Story STORY-56dbacf7c5b20de4-s9

**Owns:** `sc11`
**Depends on:** `sc1`, `sc2`, `sc3`, `sc4`, `sc5`, `sc6`, `sc7`, `sc8`, `sc9`

The order of the audit; how each advisory outcome becomes a ledger entry; how the content identity is computed with the existing content-identity function before and after the audit and over which files; changing the review rounds and report to take a complete audit where they take the previous collector's evidence today (identity re-verification and receipt identity, matched advisories as findings, the coverage section and limits where the unverified list is); the stopped response of the security review step; removing the handler's call to the previous collector, with no flag. The previous collector and its helpers are left in the repository unused by the review, for the TypeScript, Python and Rust epics to reuse or delete.

### 6.9 Story STORY-56dbacf7c5b20de4-s8

**Owns:** `sc12`
**Depends on:** `sc1`, `sc10`, `sc11`, `sc2`, `sc3`, `sc4`, `sc5`, `sc6`, `sc7`, `sc8`, `sc9`

The case list and fixture layout, how a missing real tool makes a case skipped, the rule that a language is not declared complete from skipped cases alone, and the report language epics attach to their approvals.

## 7. Non-functional targets

- **Performance:** Target, to be confirmed by measurement in the s2 and s5 designs and adjusted there if it does not hold: the repository is walked once per audit, and a walk of a 50,000-file repository completes within 10 seconds on a developer machine. Advisory lookups are batched at most 100 coordinates per request, run one at a time, and a lookup that has not answered within 60 seconds is unavailable. Each project's graph hook is bounded by the time limit its descriptor declares. A stop is never traded for a faster pass.
- **Security:** Only public-registry coordinates leave the machine. Project code runs only through a tooling session from the permission gate, which is off by default; reading lockfiles without running project code stays the default. Git-URL and tarball sources are never fetched. The repository walk follows no links. An unreadable settings file stops the review. A stopped audit returns no findings and no clean verdict.
- **Observability:** Every non-audited outcome is a ledger entry with a cause, a detail and what would resolve it; every stop names what is missing; every unit run records whether it completed, failed or could not run.
- **Durability:** The descriptor carries a schema version and the catalogue a version from their first release; an unknown descriptor version is refused by name. Per-repo settings live in the repository's own entry in the daemon's repo-config file, written only by the daemon.

## 8. Rollout

**Phase A — describe a language**

**Stories:** `s1`

s1 owns the unit, ledger, coordinate and catalogue contracts every other Story consumes.

**Backward compat:** No existing behaviour changes; the registry starts empty and the default tooling provider refuses everything.

**Phase B — gathering, advisories and the permission gate**

**Stories:** `s2`, `s5`, `s6`

Each depends only on s1, so they can be built in any order.

**Backward compat:** Nothing in a review calls them yet.

**Phase C — the report and one answer about a repository**

**Stories:** `s3`, `s7`

s3 needs a ledger produced by gathering and s7 needs claiming from s2.

**Backward compat:** The build gate, package tool and analyzer keep their present behaviour for npm, pip, pipenv, poetry and cargo until their language epics migrate them (k6).

**Phase D — the stop decision**

**Stories:** `s4`

s4 follows the report and only decides; nothing calls it until the audit runner.

**Backward compat:** No review changes.

**Phase E — the security review's one audit**

**Stories:** `s9`

s9 depends on s2 to s6 and is the only Story that changes the security review.

**Backward compat:** None for the security review, by decision (k17): the previous dependency audit is replaced, and a repository with any ecosystem that has no unit, npm, pip-family and cargo included, gets a stop instead of findings, with no flag. Nothing calls the security review until the review orchestration is built.

**Phase F — the shared acceptance suite**

**Stories:** `s8`

s8 depends on s4, s5, s6, s7 and s9 and runs each language through the audit runner.

**Backward compat:** Adds cases and fixtures only.

**Ordering rationale:** The order follows the Define's dependsOn edges: s1 first; s2, s5 and s6 after s1; s3 after s2 and s7 after s1 and s2; s4 after s3; s9 after s2, s3, s4, s5 and s6; s8 last after s4, s5, s6, s7 and s9. Every contract owner lands before its consumers.

**Risky bits**

| Area | Why | Mitigation |
| :--- | :--- | :--- |
| The security review stops on nearly every repository from s9 until language epics land | No ecosystem has a unit when the foundation ships, so any recognised manifest stops the review, including insrc's npm and Gradle projects. | This is the decided behaviour and nothing calls the review meanwhile. Order the TS/JS epic and the JVM epic (which includes Gradle) first, so insrc's own review completes as early as possible. |
| Changing the review rounds' input (s9) | The rounds and the report consume the previous collector's evidence, including a content identity re-verified between rounds; replacing that input touches code that is otherwise outside this Epic. | s9's design lists every consumer of the old evidence, keeps identity verification at the same three points, and tests that a change to a read file between rounds is still refused. |
| Descriptor schema or marker catalogue too narrow (s1) | Both are chosen before any language epic exists; Gradle multi-module builds may have no lockfile, and an ecosystem missing from the catalogue goes undetected. | Version both from the first release, register draft Gradle and Go units against the schema in s1's tests, state the catalogue limit, and have each language epic add its markers. |
| Behaviour drift when the three live tools switch to the contents query (s7) | The package tool picks the first lockfile, and the build gate treats mixed markers as unknown; both are in live use. | Characterization tests for npm, pip-family and cargo before switching, rerun after. |

## 9. Alternatives considered

### 9.1 a1: Declarative language descriptors with one generic engine

Each language is a data record; one engine does detection, dispatch, resolution and reporting for every record.

Every language is a plain data record naming the files it claims, the directories it skips, its version scheme by name, its test-file patterns and its typecheck and test commands. One generic engine reads all records, claims paths for every record that matches, establishes graphs by one of a small closed set of named strategies and writes the coverage ledger.

The four existing places become readers of the same records, and adding a language is a data edit plus fixtures. Ecosystems whose graph needs their own build tool need behaviour a closed set of strategies cannot express, so the engine becomes the place every language epic edits.

**Pros:**
- One schema to validate, so a missing part is refused with a named field.
- The four hard-coded lists collapse into one set of records.

**Cons:**
- Ecosystem build tooling cannot be expressed as data, so the strategy set grows with each language epic.
- Per-ecosystem version rules and failure reasons end up inside the shared engine.

**Cost estimate:** M

**Rejected because:** Ecosystem build tooling and version rules cannot be expressed as data, so k1, k4, k7 and k15 are only partly met.

### 9.2 a2: Language handlers behind a delegate contract

Each language is a code handler implementing one contract; a dispatcher runs every handler that claims part of a repository.

A handler claims paths, establishes direct and transitive dependencies, compares versions, reports test naming and commands and names its coverage state. A dispatcher runs every handler that claims something and merges the outputs.

Any ecosystem can be handled and failure reasons come from the handler that knows them, but facts that are plainly data sit behind method calls, so the build gate and analyzer call into language code for table lookups and registration can check only that methods exist.

**Pros:**
- Any ecosystem is supportable because behaviour is code.
- Each handler produces its own exact failure reasons.

**Cons:**
- Test patterns and commands are buried in methods, so the build gate and analyzer need handler calls.
- Registration cannot check completeness as strictly as a schema.

**Cost estimate:** L

**Rejected because:** Table data sits behind method calls, so k11 is only partly met.

### 9.3 a3: Descriptor plus behaviour hooks behind one registered contract — **CHOSEN**

A language is a data descriptor for what is declarative plus typed hooks for what is not; core owns detection, dispatch, the ledger and the stop decision, and one assembly Story makes it the security review's only dependency audit.

A language registers one unit: a descriptor (claimed files, skip directory names, test naming, commands, version scheme, and per project kind whether the graph is read from files or needs tooling and how long it may take) and hooks (read a graph, run tooling in isolation, compare versions). Registration refuses an incomplete or inconsistent unit and names the part. Core owns a catalogue of known ecosystem markers, a dispatcher that runs every claiming unit, one coverage ledger whose every non-audited entry records its cause, a coverage report, a stop evaluator, a public-only advisory client and a per-repo tooling permission.

One audit assembly is the only place that joins dispatch, advisories, the ledger, the report and the stop decision, and the security review step handler calls it in place of the previous collector. The build gate, package tool and analyzer read the descriptor part through one contents query and keep their own paths for languages not yet described, and a shared acceptance suite proves each language.

**Pros:**
- Data stays data for the build gate and analyzer, while build-tool behaviour and version rules stay inside each language's hooks.
- Registration is checked by schema and by descriptor-to-hook consistency, so the named missing part is exact.
- Every cause of a gap is recorded in one ledger that both the report and the stop decision read, so they cannot disagree.
- The security review has exactly one dependency audit, so there is no second path to keep consistent.

**Cons:**
- Two surfaces, descriptor and hooks, that a maintainer must learn.
- Until language epics land, the security review stops on every repository whose ecosystems have no unit.
- The catalogue and the descriptor schema chosen now may miss a later ecosystem, so both need versioning.

**Cost estimate:** L

### 9.4 a4: One external multi-ecosystem scanner behind a thin adapter

Delegate detection and advisory matching to a single external scanner and adapt its output.

The foundation drives one external scanner that understands many lockfile formats and writes its findings into the coverage ledger through an adapter, with a small shared table for test naming and commands.

This moves the hard rules onto a tool the project does not control: it must be installed, its output readable, its queries limited to public coordinates, and it must run without executing repository code.

**Pros:**
- Widest ecosystem reach for the least new parsing code.

**Cons:**
- Whether a scanner sends only public coordinates and runs without executing repository code is not established, so k3, k4 and k10 depend on it.
- The four hard-coded lists remain, so the described-once goal is not delivered.

**Cost estimate:** M

**Rejected because:** Depends on an unverified tool for k3, k4, k9, k10, k14 and k15 and violates k11.

## 10. References

- **[[c1]]** `code` `src/workflow/security-review/dependency-advisories.ts:57-76` — "const MANIFEST_FILES: ReadonlyArray<readonly [string, Manager]> = ["
- **[[c2]]** `code` `src/daemon/tools/builtins/pkg/index.ts:41-44` — "export type Manager ="
- **[[c3]]** `code` `src/daemon/steps/build-step/validation-checks.ts:52` — "export type ProjectType = 'node' | 'python' | 'go' | 'rust' | 'jvm' | 'unknown';"
- **[[c4]]** `code` `src/analyze/explore/test-locate.ts:47-48` — "const TEST_STEM_RX = /^(test_|spec_)|(_test|_spec)$/i;"
- **[[c5]]** `code` `src/workflow/review-round/evidence-provider.ts:24` — "export type EvidenceProviderCategory = 'secret-scan' | 'sast' | 'dependency-sbom' | 'iac-container' | 'language-native';"
- **[[c6]]** `code` `src/workflow/security-review/run-security-review.ts:96` — "export async function verifyContentIdentityMatch(repoPath: string, targets: ReviewTargets, advisoryEvidence: SecurityAdvisoryEvidence): Promise<void> {"
- **[[c7]]** `code` `src/daemon/steps/build-step/command-setting.ts` — "export class BuildSettingUnreadable extends Error {"
- **[[c8]]** `code` `src/workflow/security-review/handle-security-review-step.ts:353` — "const advisoryEvidence = await collectAdvisories(repoPath, targets);"
- **[[c9]]** `code` `src/workflow/security-review/content-identity.ts:100` — "export async function computeContentIdentity(repoPath: string, targets: ReviewTargets): Promise<string> {"
- **[[c10]]** `code` `src/workflow/security-review/run-security-review.ts:205` — "export function runSecurityReview("
- **[[c17]]** `stakeholder` `user decision in chat that the security review needs no legacy support` — "review is disabled, no one calls the security review till the review orchestration is built. No legacy support needed"

## Citations

- **[[c1]]** `code` `src/workflow/security-review/dependency-advisories.ts:57-76` — "const MANIFEST_FILES: ReadonlyArray<readonly [string, Manager]> = ["
- **[[c2]]** `code` `src/daemon/tools/builtins/pkg/index.ts:41-44` — "export type Manager ="
- **[[c3]]** `code` `src/daemon/steps/build-step/validation-checks.ts:52` — "export type ProjectType = 'node' | 'python' | 'go' | 'rust' | 'jvm' | 'unknown';"
- **[[c4]]** `code` `src/analyze/explore/test-locate.ts:47-48` — "const TEST_STEM_RX = /^(test_|spec_)|(_test|_spec)$/i;"
- **[[c5]]** `code` `src/workflow/review-round/evidence-provider.ts:24` — "export type EvidenceProviderCategory = 'secret-scan' | 'sast' | 'dependency-sbom' | 'iac-container' | 'language-native';"
- **[[c6]]** `code` `src/workflow/security-review/run-security-review.ts:96` — "export async function verifyContentIdentityMatch(repoPath: string, targets: ReviewTargets, advisoryEvidence: SecurityAdvisoryEvidence): Promise<void> {"
- **[[c7]]** `code` `src/daemon/steps/build-step/command-setting.ts` — "export class BuildSettingUnreadable extends Error {"
- **[[c8]]** `code` `src/workflow/security-review/handle-security-review-step.ts:353` — "const advisoryEvidence = await collectAdvisories(repoPath, targets);"
- **[[c9]]** `code` `src/workflow/security-review/content-identity.ts:100` — "export async function computeContentIdentity(repoPath: string, targets: ReviewTargets): Promise<string> {"
- **[[c10]]** `code` `src/workflow/security-review/run-security-review.ts:205` — "export function runSecurityReview("
- **[[c17]]** `stakeholder` `user decision in chat that the security review needs no legacy support` — "review is disabled, no one calls the security review till the review orchestration is built. No legacy support needed"
