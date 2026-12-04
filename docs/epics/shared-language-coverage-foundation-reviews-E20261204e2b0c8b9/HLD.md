<!-- insrc:artifact HLD-e2b0c8b9b30b6a93 -->

# HLD: shared-language-coverage-foundation-reviews

## Summary

**Tracker:** [insors-ai/insrc#484](https://github.com/insors-ai/insrc/issues/484)

Languages are added by describing them once, and a shared core finds them, looks up advisories for their public packages, reports what was covered and stops a review when anything required is missing. A security review first makes a private copy of a stated scope, the latest commit plus the files the request names, and runs everything on that copy, so other work in the repository cannot change what is reviewed.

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

> See **DEF-e2b0c8b9b30b6a93** § 1. Problem

## 2. Framework summary

A language is registered as a LanguageUnit: a validated description, including its source file suffixes, plus typed behaviour hooks, held in one shipped registry. A shared core owns the marker catalogue, gathering (one walk in which every claiming unit runs, with ignore and link rules), the coverage ledger, the report, the stop decision, the public-only advisory client with the repository's mirror and private-name settings, and the permission gate that runs project tooling in a sandbox on Linux, macOS or Windows Subsystem for Linux 2 once that platform is proven. A security review first materialises a snapshot: the latest commit's bytes plus the current content of the named files, in a private folder outside the repository. One audit runner joins gathering, lookup, ledger, report and stop over that snapshot, and the security review step handler calls it as the review's only dependency audit. The code rounds read the snapshot and use the registered repository's graph through path translation; the snapshot is never indexed. The audit can be cancelled from end to end. A stop returns no findings and no clean verdict, with no flag. The build gate, the package tool and the analyzer read the descriptions through one contents query and keep their present behaviour for languages not yet described.

## 3. Architecture shape

Core layers. (1) A registry of LanguageUnits refuses a unit whose description fails its schema or disagrees with its hooks; one shipped registry is built from the repository's list of units, empty at first. A marker catalogue names ecosystems the core can detect whether or not a unit claims them. (2) A gatherer walks a root once, never following links, asks every unit which projects it claims, runs each graph hook within its time limit, and returns each unit's runs, dependencies and a coverage ledger. Told to apply ignore rules, it skips folders the root's .gitignore files ignore that hold no committed file, and uncommitted ignored links, and records each; any other link that leads outside, cannot be resolved, leads into a skipped folder or carries a claimed or marker name is a gap. It can claim without running a hook, and every call takes a cancellation signal. (3) The report and the stop decision read the same ledger. (4) Two services sit beside the gatherer: the advisory client, which classifies each dependency by provenance using the repository's declared mirrors and private name patterns and sends only public coordinates, and the permission gate, which supplies a sandboxed tooling session over a given root only when the registered repository permits it and the platform is proven. (5) The snapshot builder (new, beside the security review) writes the latest commit's objects byte for byte, without checking anything out, then the named files as they are now, into an owner-only folder under the daemon's own temporary folder (src/shared/paths.ts), submodule commits included from the local object store, and records what it left out: uncommitted changes not named, ignored folders and links of the checkout, and content that is not available locally. It removes the folder when the review ends and removes abandoned ones later. It is not a linked git working tree and writes nothing into the repository's git data. (6) The audit runner assembles layers 1 to 4 over the snapshot's root while reading settings from the registered repository, adds the snapshot's left-out content to the ledger, and returns complete or stopped. The security review step handler (src/workflow/security-review/handle-security-review-step.ts) checks index freshness for the named files, builds the snapshot, runs the audit, runs the rounds over the snapshot only after a complete audit, and removes the snapshot. The identity over the live checkout and its re-verification are replaced by the snapshot's identity. The rounds' read tools start in the snapshot; the analyze tools they may call answer from the registered repository's graph, with paths translated into and out of the snapshot, and a finding is kept as confirmed only against a file the snapshot holds. Every type a contract sketch names is defined in a contract owned by that Story or by an ancestor of it in the Define's Story graph, or is an existing repository type it names as existing.

## 4. Diagrams

- [ER model](./er-model.html)
- [Sequence diagram](./sequence-diagram.html)

## 5. Shared contracts

### 5.1 sc1: LanguageUnit contract

**Owner Story:** `s1`
**Consumed by:** `s2`, `s4`, `s5`, `s6`, `s7`, `s9`, `s8`

**Purpose:** The one registered description of a language and the base types later Stories share, including its source file suffixes, the claim rule grammar, the read-only file view, the tooling session types, the shipped registry and the unreadable-setting marker.

**Interface sketch (type-level):**

```
interface LanguageDescriptor {
  readonly languageId: string;
  readonly schemaVersion: number;
  readonly claims: readonly ClaimRule[];
  readonly sourceSuffixes: readonly string[];      // e.g. '.ts'; files so named are never listed as unclaimed
  readonly skipDirectoryNames: readonly string[];  // directory NAMES, never paths
  readonly projects: readonly ProjectKindDescriptor[];
  readonly testFileNaming: readonly string[];      // regular-expression sources, matched against the repository-relative '/' path
  readonly typecheckCommand: readonly string[] | null;
  readonly testCommand: readonly string[] | null;
  readonly resultFormat: 'tap' | 'exit-code';
  readonly versionScheme: VersionSchemeId;         // sc3, same owner
}
// fileName: an exact case-sensitive name, or one leading '*' and a suffix. A name may appear in several rules; the first gives the default project kind.
interface ClaimRule { readonly fileName: string; readonly kind: 'manifest' | 'lockfile'; readonly projectKind: string }
interface ProjectKindDescriptor { readonly projectKind: string; readonly graphSource: 'files' | 'tooling'; readonly auditable: boolean; readonly graphTimeoutMs: number }
interface ClaimedProject { readonly languageId: string; readonly projectKind: string; readonly directory: string; readonly manifests: readonly string[]; readonly lockfiles: readonly string[] }
interface RepositoryFiles { list(directory: string): readonly string[]; read(path: string): Promise<string> }   // relative paths, read-only; directory names end in '/'
interface LanguageHooks {
  readGraph?(project: ClaimedProject, files: RepositoryFiles): Promise<GraphOutcome>;   // GraphOutcome: sc3
  resolveWithTooling?(project: ClaimedProject, session: ToolingSession): Promise<GraphOutcome>;  // reads the tool's files without following links
  compareVersions?(a: string, b: string): VersionOrder;
}
interface LanguageUnit { readonly descriptor: LanguageDescriptor; readonly hooks: LanguageHooks }
interface RegistrationRefusal { readonly languageId: string; readonly missing: readonly string[]; readonly inconsistent: readonly string[] }
type RegistrationOutcome = { readonly registered: true; readonly languageId: string } | { readonly registered: false; readonly refusal: RegistrationRefusal };
interface LanguageRegistry { register(unit: LanguageUnit): RegistrationOutcome; units(): readonly LanguageUnit[] }
interface LanguageRegistryFactory { empty(): LanguageRegistry; shipped(): LanguageRegistry }
interface ToolingRequest { readonly program: string; readonly args: readonly string[]; readonly timeoutMs: number }   // runs in the project's directory
interface ToolingResult { readonly exitCode: number | null; readonly stdout: string; readonly stderr: string; readonly timedOut: boolean }
interface ToolingSession { readonly workspace: string; run(request: ToolingRequest): Promise<ToolingResult>; close(): Promise<{ readonly checkoutUnchanged: boolean }> }   // close ends anything running and is safe during a run
interface ToolingRefusal { readonly reason: 'permission-off' | 'setting-unreadable' | 'unavailable'; readonly detail: string }
interface ToolingSessionProvider { sessionFor(project: ClaimedProject, signal?: AbortSignal): Promise<ToolingSession | ToolingRefusal> }   // an abort ends the session
interface SettingUnreadable { readonly unreadable: true; readonly detail: string }
```

**Assumptions cited:** [[c3]] [[c5]]

### 5.2 sc2: Coverage ledger vocabulary

**Owner Story:** `s1`
**Consumed by:** `s2`, `s3`, `s4`, `s5`, `s9`, `s8`

**Purpose:** The one set of states and causes every outcome is recorded in, including what the ignore rules left out and the registry host of a dependency not checked.

**Interface sketch (type-level):**

```
type CoverageCause =
  | 'ecosystem-unrecognised' | 'ecosystem-not-audited'
  | 'graph-not-established' | 'unit-failed' | 'walk-incomplete' | 'tooling-refused'
  | 'advisory-unavailable' | 'version-uncomparable'
  | 'declared-limit';
type NotCheckedReason = 'source-not-accessible' | 'git-url' | 'tarball-url' | 'undeclared-proxy' | 'source-undetermined' | 'ignored';
// subject: the project kind; '<ecosystem>:<name>@<version>'; a marker's ecosystem id; or 'directory' | 'link' for a part not walked
interface EntryBase { readonly languageId: string | null; readonly path: string; readonly subject: string }
type CoverageEntry =
  | (EntryBase & { readonly state: 'audited' | 'in-repository' })
  | (EntryBase & { readonly state: 'recognised-not-audited' | 'not-recognised' | 'not-checked' | 'unavailable' | 'refused' | 'failed'; readonly cause: CoverageCause; readonly notCheckedReason?: NotCheckedReason; readonly registryHost?: string; readonly detail: string; readonly toResolve: string });
interface CoverageLedger { readonly entries: readonly CoverageEntry[]; readonly unclaimedFiles: readonly string[] }   // never a source file of a described language
```

**Assumptions cited:** [[c5]] [[c7]]

### 5.3 sc3: Coordinate, provenance, graph and version model

**Owner Story:** `s1`
**Consumed by:** `s2`, `s5`, `s9`, `s8`

**Purpose:** How a resolved dependency is identified and where it came from, what a graph hook returns, and how versions are compared for a unit, including the answer 'uncomparable'.

**Interface sketch (type-level):**

```
// 'declared-mirror': the project's own files put the host in place of the public registry; 'other-registry': any other registry
type SourceKind = 'public-registry' | 'declared-mirror' | 'other-registry' | 'git-url' | 'tarball-url' | 'local-path' | 'workspace' | 'undetermined';
type VersionSchemeId = 'semver' | 'pep440' | 'go-module' | 'maven' | 'nuget' | 'gem' | 'custom';   // semver, go-module and custom are provided here
interface Coordinate { readonly ecosystem: string; readonly name: string; readonly version: string }   // ecosystem: the advisory service's name
interface ResolvedDependency { readonly coordinate: Coordinate; readonly direct: boolean; readonly source: SourceKind; readonly registryHost?: string }
interface GraphOutcome { readonly established: boolean; readonly dependencies: readonly ResolvedDependency[]; readonly reason?: string }
type VersionOrder = 'less' | 'equal' | 'greater' | 'uncomparable';
interface VersionComparers { comparerFor(unit: LanguageUnit): (a: string, b: string) => VersionOrder }
interface VersionComparersFactory { create(): VersionComparers }
```

**Assumptions cited:** [[c7]]

### 5.4 sc4: Known-ecosystem marker catalogue

**Owner Story:** `s1`
**Consumed by:** `s2`, `s9`, `s8`

**Purpose:** The maintained list of files that show an ecosystem is present, with its stated limit.

**Interface sketch (type-level):**

```
interface EcosystemMarker { readonly ecosystem: string; readonly fileNamePattern: string; readonly toSupport: string }
interface MarkerCatalogue { readonly version: number; readonly knownLimit: string; match(fileName: string): readonly EcosystemMarker[]; list(): readonly EcosystemMarker[] }
interface MarkerCatalogueFactory { shipped(): MarkerCatalogue }
```

**Assumptions cited:** [[c7]]

### 5.5 sc5: Gathering contract

**Owner Story:** `s2`
**Consumed by:** `s7`, `s9`, `s8`

**Purpose:** How a whole root is claimed and run: every claiming unit runs, no order decides anything, ignore and link rules are applied when asked for, a failed or over-time unit is recorded, claiming can be asked for without running any hook, and a call can be cancelled.

**Interface sketch (type-level):**

```
// 'gitignore': the root is a git working tree and its .gitignore files apply; 'none': walk everything, as for a review snapshot
interface GatherOptions { readonly ignoreRules: 'gitignore' | 'none'; readonly signal?: AbortSignal }
interface ProjectGraph { readonly project: ClaimedProject; readonly dependencies: readonly ResolvedDependency[] }
interface UnitRun { readonly languageId: string; readonly projects: readonly ClaimedProject[]; readonly graphs: readonly ProjectGraph[]; readonly outcome: 'completed' | 'failed' | 'could-not-run'; readonly failure?: string }
interface ClaimResult { readonly projects: readonly ClaimedProject[]; readonly ledger: CoverageLedger }
interface GatherResult { readonly units: readonly UnitRun[]; readonly ledger: CoverageLedger }
interface Gatherer { claim(root: string, options: GatherOptions): Promise<ClaimResult>; gather(root: string, options: GatherOptions): Promise<GatherResult> }   // rejects when cancelled
interface GathererFactory { create(parts: { readonly registry: LanguageRegistry; readonly catalogue: MarkerCatalogue; readonly tooling: ToolingSessionProvider }): Gatherer }
```

**Assumptions cited:** [[c5]] [[c21]] [[c24]]

### 5.6 sc6: Coverage report

**Owner Story:** `s3`
**Consumed by:** `s9`, `s8`

**Purpose:** The single report section built from a coverage ledger, naming skipped content and counting what was not checked per undeclared registry host, and the one way repository and service text is shown.

**Interface sketch (type-level):**

```
type CoverageHeading = 'audited' | 'in-repository' | 'recognised-not-audited' | 'not-recognised' | 'not-checked' | 'unavailable' | 'refused' | 'failed';
interface RegistryTally { readonly host: string; readonly notChecked: number; readonly howToDeclare: string }
interface CoverageSection { readonly allAudited: boolean; readonly groups: readonly { readonly heading: CoverageHeading; readonly entries: readonly CoverageEntry[] }[]; readonly registries: readonly RegistryTally[]; readonly unclaimedFiles: readonly string[] }
interface CoverageReporter { build(ledger: CoverageLedger): CoverageSection; render(section: CoverageSection): string; plainText(value: string): string }
interface CoverageReporterFactory { create(): CoverageReporter }
```

**Assumptions cited:** [[c5]]

### 5.7 sc7: Stop decision and required coverage

**Owner Story:** `s4`
**Consumed by:** `s9`, `s8`

**Purpose:** The one rule that turns a coverage ledger into complete or a named stop, and the per-repo setting that declares required coverage.

**Interface sketch (type-level):**

```
interface RequiredCoverageSetting { readonly paths: readonly string[] }   // default []
interface RequiredCoverageSettingReader { read(repoPath: string): RequiredCoverageSetting | SettingUnreadable }   // repoPath: the registered repository
type StopCause = Exclude<CoverageCause, 'declared-limit'> | 'required-coverage-missing' | 'setting-unreadable';
interface StopReason { readonly cause: StopCause; readonly subject: string; readonly path: string; readonly missing: string; readonly toResolve: string }
type CoverageDecision = { readonly kind: 'complete'; readonly limits: readonly CoverageEntry[] } | { readonly kind: 'stopped'; readonly stops: readonly StopReason[] };
interface StopEvaluator { evaluate(ledger: CoverageLedger, setting: RequiredCoverageSetting | SettingUnreadable): CoverageDecision }
interface StopRuleFactory { evaluator(): StopEvaluator; settingReader(): RequiredCoverageSettingReader }
```

**Assumptions cited:** [[c6]]

### 5.8 sc8: Advisory client and provenance settings

**Owner Story:** `s5`
**Consumed by:** `s9`, `s8`

**Purpose:** The one path advisories are looked up through: it classifies every dependency using the repository's declared mirrors and private name patterns, sends only public coordinates, gives every dependency exactly one outcome and can be cancelled.

**Interface sketch (type-level):**

```
interface AdvisoryMatch { readonly advisoryId: string; readonly affectedRange: string; readonly severity: string; readonly advisoryDestination: string }
type AdvisoryOutcome =
  | { readonly kind: 'matched'; readonly matches: readonly AdvisoryMatch[] }
  | { readonly kind: 'clean' }
  | { readonly kind: 'in-repository' }
  | { readonly kind: 'not-checked'; readonly reason: NotCheckedReason }
  | { readonly kind: 'unavailable'; readonly detail: string }
  | { readonly kind: 'version-uncomparable'; readonly detail: string };
interface AdvisoryResult { readonly dependency: ResolvedDependency; readonly outcome: AdvisoryOutcome }
interface MirrorDeclaration { readonly registryHost: string; readonly mirrorOf: 'public-registry' }
interface ProvenanceSetting { readonly mirrors: readonly MirrorDeclaration[]; readonly privateNamePatterns: readonly string[] }
interface ProvenanceSettingReader { read(repoPath: string): ProvenanceSetting | SettingUnreadable }
interface AdvisoryClient { lookup(unit: LanguageUnit, dependencies: readonly ResolvedDependency[], provenance: ProvenanceSetting, signal?: AbortSignal): Promise<readonly AdvisoryResult[]> }   // one result per dependency, in order; rejects when cancelled
interface AdvisoryTransport { send(url: string, init: { readonly method: 'GET' | 'POST'; readonly body?: string }, signal: AbortSignal): Promise<{ readonly status: number; readonly body: string }> }
interface AdvisoryClientFactory { create(parts: { readonly transport: AdvisoryTransport; readonly comparers: VersionComparers; readonly now: () => number }): AdvisoryClient; settingReader(): ProvenanceSettingReader }
```

**Assumptions cited:** [[c7]] [[c23]] [[c24]]

### 5.9 sc9: Tooling permission gate

**Owner Story:** `s6`
**Consumed by:** `s9`, `s8`

**Purpose:** The per-repo permission, off by default, and the sandboxed tooling sessions over a given root, on proven platforms only.

**Interface sketch (type-level):**

```
interface ResolutionPermissionSetting { readonly allowProjectTooling: boolean }   // default false, per registered repository
interface PermissionSettingReader { read(repoPath: string): ResolutionPermissionSetting | SettingUnreadable }
interface ToolingScope { readonly settingsRepo: string; readonly root: string }   // the registered repository, and the tree the private copy is made from
type ToolingPlatform = 'linux' | 'macos' | 'wsl2';
interface PermissionGate extends ToolingSessionProvider { readonly setting: ResolutionPermissionSetting | SettingUnreadable }
interface PermissionGateFactory { forScope(scope: ToolingScope): PermissionGate; provenPlatforms(): readonly ToolingPlatform[] }
interface PermissionGateFactoryProvider { create(parts: { readonly settings: PermissionSettingReader }): PermissionGateFactory; settingReader(): PermissionSettingReader }
```

**Assumptions cited:** [[c9]] [[c22]] [[c28]]

### 5.10 sc10: Repository contents query

**Owner Story:** `s7`
**Consumed by:** `s8`

**Purpose:** The one question the package tool, the build gate and the analyzer ask about described languages, answered by claiming only over the live repository with its ignore rules.

**Interface sketch (type-level):**

```
interface RepositoryContents {
  readonly projects: readonly ClaimedProject[];
  readonly languages: readonly { readonly languageId: string; readonly sourceSuffixes: readonly string[]; readonly testFilePatterns: readonly string[] }[];
  readonly commands: readonly { readonly languageId: string; readonly directory: string; readonly typecheck: readonly string[] | null; readonly test: readonly string[] | null; readonly resultFormat: 'tap' | 'exit-code' }[];
}
interface RepositoryContentsQuery { contentsOf(repoPath: string, scope: 'root-only' | 'whole-repository'): Promise<RepositoryContents> }
interface RepositoryContentsQueryFactory { create(parts: { readonly registry: LanguageRegistry; readonly gatherers: GathererFactory; readonly catalogue: MarkerCatalogue }): RepositoryContentsQuery }
```

**Assumptions cited:** [[c3]] [[c5]]

### 5.11 sc13: Review snapshot

**Owner Story:** `s10`
**Consumed by:** `s9`, `s8`

**Purpose:** The private copy a security review runs on: what it holds, what it left out, its identity, the translation of paths between it and the registered repository, and its removal.

**Interface sketch (type-level):**

```
interface SnapshotRequest { readonly repoPath: string; readonly namedPaths: readonly string[] }   // repoPath: the registered repository
type LeftOutKind = 'uncommitted-change' | 'ignored-directory' | 'ignored-link' | 'content-unavailable';
interface LeftOutPath { readonly path: string; readonly kind: LeftOutKind; readonly detail: string }
interface NamedFile { readonly path: string; readonly digest: string | null }   // null: named and no longer present
interface ReviewSnapshot {
  readonly repoPath: string;
  readonly root: string;
  readonly commit: string;
  readonly named: readonly NamedFile[];
  readonly leftOut: readonly LeftOutPath[];
  readonly identity: string;                                   // over the commit and the named files
  toSnapshotPath(repositoryPath: string): string | undefined;  // undefined: the snapshot does not hold it
  toRepositoryPath(snapshotPath: string): string | undefined;
  remove(): Promise<void>;
}
interface SnapshotBuilder { create(request: SnapshotRequest, signal?: AbortSignal): Promise<ReviewSnapshot> }
interface SnapshotBuilderFactory { create(parts: { readonly temporaryParent: string }): SnapshotBuilder }
```

**Assumptions cited:** [[c18]] [[c19]] [[c20]]

### 5.12 sc11: Audit runner

**Owner Story:** `s9`
**Consumed by:** `s8`

**Purpose:** The security review's only dependency audit. It gathers the snapshot, looks up advisories, merges every outcome and the snapshot's left-out content into the ledger, reports and decides, using the registered repository's settings, and can be cancelled.

**Interface sketch (type-level):**

```
interface AuditRequest { readonly snapshot: ReviewSnapshot }   // settings come from snapshot.repoPath, content from snapshot.root
type AuditOutcome =
  | { readonly kind: 'complete'; readonly coverage: CoverageSection; readonly advisories: readonly AdvisoryResult[]; readonly limits: readonly CoverageEntry[] }
  | { readonly kind: 'stopped'; readonly coverage: CoverageSection; readonly stops: readonly StopReason[] };
interface AuditRunner { run(request: AuditRequest, signal?: AbortSignal): Promise<AuditOutcome> }   // rejects when cancelled
interface AuditRunnerParts {
  readonly registry: LanguageRegistry; readonly catalogue: MarkerCatalogue; readonly gatherers: GathererFactory; readonly gates: PermissionGateFactory;
  readonly advisories: AdvisoryClient; readonly provenance: ProvenanceSettingReader;
  readonly requiredCoverage: RequiredCoverageSettingReader; readonly evaluator: StopEvaluator; readonly reporter: CoverageReporter;
}
interface AuditRunnerFactory { create(parts: AuditRunnerParts): AuditRunner }
```

**Assumptions cited:** [[c5]] [[c6]] [[c7]] [[c9]] [[c17]] [[c24]]

### 5.13 sc12: Shared acceptance suite

**Owner Story:** `s8`

**Purpose:** The one set of cases each language epic runs against its own fixtures; a language is declared complete only when every case passed and none was skipped.

**Interface sketch (type-level):**

```
interface AcceptanceFixture { readonly ecosystem: string; readonly repositoryRoot: string; readonly needsTool?: string }
interface AcceptanceCaseResult { readonly caseId: string; readonly status: 'passed' | 'failed' | 'skipped'; readonly detail: string }
interface AcceptanceReport { readonly languageId: string; readonly results: readonly AcceptanceCaseResult[]; readonly declaredComplete: boolean }   // true only when every result passed
interface AcceptanceSuite { run(unit: LanguageUnit, fixtures: readonly AcceptanceFixture[], parts: AuditRunnerParts): Promise<AcceptanceReport> }
```

**Assumptions cited:** [[c5]] [[c25]]

## 6. Story boundaries

### 6.1 Story STORY-e2b0c8b9b30b6a93-s1

**Owns:** `sc1`, `sc2`, `sc3`, `sc4`

The description schema and its checker, the registry's storage and refusal messages, the shipped list of units, the schema-version rule, the default tooling provider that refuses everything, the semver, Go module and custom orderings, the contents and versioning of the marker catalogue, and the draft Gradle and Go units used in tests.

### 6.2 Story STORY-e2b0c8b9b30b6a93-s2

**Owns:** `sc5`
**Depends on:** `sc1`, `sc2`, `sc3`, `sc4`

How the walk visits a root, how the .gitignore and committed-file rules and the link rules are applied and recorded, how claims are attributed and source files left out of the unclaimed list, how a hook is guarded, abandoned and cancelled, and whether the indexer's existing file filter can be reused for the ignore rule without its extra sources and exclusions.

### 6.3 Story STORY-e2b0c8b9b30b6a93-s3

**Owns:** `sc6`
**Depends on:** `sc2`

The rules that put each entry under exactly one heading, heading wording, the per-host tally, the naming of skipped content, the all-audited line, the rendered text and its escaping.

### 6.4 Story STORY-e2b0c8b9b30b6a93-s4

**Owns:** `sc7`
**Depends on:** `sc1`, `sc2`

Which causes stop and which are limits, the wording of what is missing, how the required-coverage setting is stored, validated and read, and the Review settings group with its rows in the terminal interface, the VS Code panel and the JetBrains section.

### 6.5 Story STORY-e2b0c8b9b30b6a93-s5

**Owns:** `sc8`
**Depends on:** `sc1`, `sc2`, `sc3`

The advisory service and batching, the provenance-to-outcome rules including private name patterns and how an undeclared registry is explained, how the mirror and pattern settings are stored and read, matching a version against a range with the unit's comparer, retry, timeout and cancellation.

### 6.6 Story STORY-e2b0c8b9b30b6a93-s6

**Owns:** `sc9`
**Depends on:** `sc1`

The permission setting and its default, the private copy and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms, cancellation and the guidance for enabling permission.

### 6.7 Story STORY-e2b0c8b9b30b6a93-s7

**Owns:** `sc10`
**Depends on:** `sc1`, `sc5`

How the build gate, the package tool and the analyzer are switched to the contents query for described languages while keeping their present paths for npm, pip-family and cargo, and the tests that pin those paths.

### 6.8 Story STORY-e2b0c8b9b30b6a93-s10

**Owns:** `sc13`

How the commit's objects are written without a checkout, how links, submodules and large-file pointers are materialised or recorded as unavailable, how the named files are checked and copied, how left-out content is listed, where the folder lives and how abandoned ones are removed; changing the review rounds and report to run on the snapshot, state its scope and take receipt identity from it; the translation of the analyze tools' paths in the read-only session and the confirmation of findings against snapshot files; keeping the freshness pause for the named files; and removing the live-checkout identity re-verification from the rounds.

### 6.9 Story STORY-e2b0c8b9b30b6a93-s9

**Owns:** `sc11`
**Depends on:** `sc1`, `sc13`, `sc2`, `sc3`, `sc4`, `sc5`, `sc6`, `sc7`, `sc8`, `sc9`

The order of the audit; how each advisory outcome and each left-out path becomes a ledger entry; changing the review rounds and report to take a complete audit where they take the previous collector's evidence; the stopped response and its record; cancellation through the step; and removing the handler's call to the previous collector, with no flag. The previous collector stays in the repository unused by the review.

### 6.10 Story STORY-e2b0c8b9b30b6a93-s8

**Owns:** `sc12`
**Depends on:** `sc1`, `sc10`, `sc11`, `sc13`, `sc2`, `sc3`, `sc4`, `sc5`, `sc6`, `sc7`, `sc8`, `sc9`

The case list and fixture layout with its required cases, how a missing tool or service makes a case skipped, the rule that completeness needs every case passed, the stand-in advisory transport, and the report language epics attach to their approvals.

## 7. Non-functional targets

- **Performance:** Targets to be confirmed by measurement in the Story designs: a snapshot of a 50,000-file repository is written within 5 minutes and a gather of it completes within 60 seconds on a developer machine; the snapshot is gathered once per audit. Advisory requests carry at most 100 coordinates, run one at a time, and one unanswered within 60 seconds is unavailable. Each graph hook is bounded by the limit its description declares. A stop is never traded for a faster pass.
- **Security:** Only public-registry coordinates leave the machine, never a name matching the repository's private patterns. Project code runs only in a sandbox from the permission gate, off by default, on a platform recorded as proven; it cannot read home folders, other disks or shares, including Windows drives, or start Windows programs, and the network stays shared. The snapshot is an owner-only folder outside the repository, written from raw objects so no repository filter or export rule runs or alters content, and it is removed when the review ends. The walk follows no links. An unreadable settings file stops the review. A stopped or cancelled audit returns no findings and no clean verdict.
- **Observability:** The report states the commit, the named files and everything left out; every outcome not audited is a ledger entry with a cause and what would resolve it; every stop names what is missing; every unit run records whether it completed, failed or could not run.
- **Durability:** The description carries a schema version and the catalogue a version from their first release. Per-repo settings live in the repository's own entry written by the daemon. Abandoned snapshots are removed later; review records stay in the registered repository.

## 8. Rollout

**Phase A — describing a language**

**Stories:** `s1`

Every other contract builds on the description, ledger vocabulary, coordinate model and catalogue.

**Backward compat:** Nothing existing changes.

**Phase B — gathering, report and stop rule**

**Stories:** `s2`, `s3`, `s4`

Gathering produces the ledger the report and the stop rule read; s4 also adds the Review settings group to the three settings screens.

**Backward compat:** No review calls them yet; existing settings behave as before.

**Phase C — advisories and project tooling**

**Stories:** `s5`, `s6`

Both depend only on s1 and give the audit its two outside services. macOS and Windows Subsystem for Linux 2 stay refused until proven on real or virtual machines.

**Backward compat:** The existing audit is unchanged.

**Phase D — one answer for the other tools**

**Stories:** `s7`

The build gate, package tool and analyzer switch for described languages once gathering can claim.

**Backward compat:** npm, the pip family and cargo keep their present behaviour, pinned by tests.

**Phase E — the review snapshot**

**Stories:** `s10`

The rounds move to a fixed copy before the new audit is wired in, so the audit is built against the snapshot.

**Backward compat:** No compatibility is kept for the security review, which has no caller. Until Phase F the previous audit still reads the live checkout while the rounds read the snapshot.

**Phase F — the security review's one audit**

**Stories:** `s9`

Joins gathering, services, report and stop rule over the snapshot and removes the previous audit from the review.

**Backward compat:** From this release the review stops on any ecosystem without a language unit, with no flag.

**Phase G — the shared acceptance suite**

**Stories:** `s8`

Proves the finished chain for each language epic.

**Backward compat:** Test-only; nothing existing changes.

**Ordering rationale:** Owners land before consumers: the description first, then the ledger's producer and readers, the services, the contents query, the snapshot, the audit that consumes all of them and the snapshot, and finally the suite.

**Risky bits**

| Area | Why | Mitigation |
| :--- | :--- | :--- |
| Sandboxes on macOS and Windows Subsystem for Linux 2 | Apple's command-line sandbox tool is deprecated and the Windows drive and program protections are untried; a weak sandbox would expose the user's files to project code. | Each platform stays refused until its protections pass on the virtual machines of the second machine and the result is recorded in the shipped list of proven platforms. |
| The review snapshot and the live graph | Writing a large commit costs time and disk, the graph can hold other work's edits, and a repository path leaking into a round would read outside the scope. | Measure the snapshot against its target, translate every path in the analyze tools' arguments and answers, confirm each finding against a snapshot file and mark others out of scope. |
| Content that is not in the commit's own objects | Submodules not initialised and large-file pointers without a local object would leave parts of the scope unread. | Materialise them from the local object stores; what is missing is recorded as unavailable and stops the review naming how to fetch it. |
| Every review stops at first release | No language unit ships with the foundation, so any recognised ecosystem stops the review. | Decided and stated; the TypeScript and JVM language epics come first. |

## 9. Alternatives considered

### 9.1 a1: Registered language units over a shared core, with the review run on a materialised snapshot — **CHOSEN**

Languages register a description and hooks; a shared core gathers, looks up, reports and decides; the review first writes the latest commit and the named files into a private folder and runs everything there.

The shared core of the earlier design stays: a registry of language units, one gathering walk, one coverage ledger, report and stop rule, one public-only advisory client, a permission gate with sandboxed tooling, one contents query for the other tools and one acceptance suite. Gathering applies ignore rules when asked and takes a cancellation signal that also reaches tooling and lookups.

A new snapshot step runs before the audit. It writes the committed files of the latest commit, byte for byte from the repository's objects, and then the current content of the named files, into an owner-only folder under the daemon's own temporary area, records what it left out, and removes the folder when the review ends. The audit, the tooling sandbox and both code rounds read only that folder; settings and the graph index stay those of the registered repository, with paths translated for the rounds.

**Pros:**
- Meets the defined scope: nothing another agent does after the copy is made changes what the review reads.
- Reuses the earlier design's contracts and removes the audit's change-detection machinery.
- Writes raw committed bytes, so repository filters and export rules neither run nor alter content.

**Cons:**
- Each review writes the whole commit to disk.
- The graph is of the live checkout, so its answers need translating and can differ from the copy.
- Submodule contents need their own handling.

**Cost estimate:** L

### 9.2 a2: Same core, with the snapshot as a linked git working tree

The private copy is a detached linked working tree of the repository with the named files laid over it.

The language core is unchanged. For each review the daemon adds a detached linked working tree at the latest commit in its temporary area, copies the named files over it, runs the audit and rounds there, and removes it afterwards.

**Pros:**
- Little code to produce the copy; submodule and ignore behaviour come from git.

**Cons:**
- Adds and removes entries in the repository's own git data.
- Checkout runs configured content filters and line-ending rules.

**Cost estimate:** L

**Rejected because:** Checking out runs configured content filters without permission (violates k4) and can differ from the committed bytes (k18 partial), and it adds entries to the repository's own git data.

### 9.3 a3: Same core over the live checkout with change detection

No private copy: the review reads the live checkout and refuses if anything moved.

The review reads the registered checkout directly, pins an identity over the named files and everything the audit read, checks it between rounds, and refuses with a request to run again when it moved.

**Pros:**
- No disk cost and no path translation.

**Cons:**
- Refused repeatedly with several agents writing, and states no fixed scope.
- Reads other agents' uncommitted work.

**Cost estimate:** M

**Rejected because:** It has no defined scope (violates k18) and reads uncommitted lockfiles without their being named (violates k20); with parallel agents it refuses repeatedly.

## 10. References

- **[[c1]]** `code` `src/workflow/security-review/dependency-advisories.ts:57-76` — "const MANIFEST_FILES: ReadonlyArray<readonly [string, Manager]> = ["
- **[[c3]]** `code` `src/daemon/steps/build-step/validation-checks.ts:52` — "export type ProjectType = 'node' | 'python' | 'go' | 'rust' | 'jvm' | 'unknown';"
- **[[c5]]** `code` `src/workflow/review-round/evidence-provider.ts:24` — "export type EvidenceProviderCategory = 'secret-scan' | 'sast' | 'dependency-sbom' | 'iac-container' | 'language-native';"
- **[[c6]]** `doc` `docs/standalone/complete-language-coverage-across-reviews-E20261202ce5d9546/SPEC.md` — "Unsupported ecosystems or unresolved coverage gaps stop the review."
- **[[c7]]** `prior-artifact` `.insrc/artifacts/DEF-e2b0c8b9b30b6a93.json`
- **[[c9]]** `prior-artifact` `docs/standalone/stop-security-review-from-executing-code-E2026120140704969/S001/LLD.md`
- **[[c17]]** `stakeholder` `user decision in chat that the security review needs no legacy support` — "review is disabled, no one calls the security review till the review orchestration is built. No legacy support needed"
- **[[c18]]** `stakeholder` `user direction in chat on the review scope` — "a security review needs to have a defined scope, maybe setup a temp working tree if required. multiple agents can be working in parallel so changes can overlap"
- **[[c19]]** `stakeholder` `user direction in chat on indexing` — "the code changeed in the working branch should already be indexed. the only thing that needs to be done is translating the file names to the working tree path. do not index working trees."
- **[[c20]]** `doc` `docs/plans/language-coverage-decisions.md:26` — "4. **Uncommitted lockfiles** are read only when the request names them. Otherwise a language"
- **[[c21]]** `stakeholder` `user direction in chat on skipped folders` — "use gitignore to decide on dirs to skip for security reviews across the project"
- **[[c22]]** `stakeholder` `user direction in chat on the sandbox under Windows Subsystem for Linux` — "this needs to be handled for WSL"
- **[[c23]]** `doc` `docs/plans/language-coverage-decisions.md:62` — "14. **Private name patterns.** Each repository may list name patterns (for example"
- **[[c24]]** `doc` `docs/plans/language-coverage-decisions.md:71` — "16. **Cancellable.** Cancelling ends a running build tool and sends no further requests (a"
- **[[c25]]** `doc` `docs/plans/language-coverage-decisions.md:77` — "18. A language is declared complete only when every acceptance case passed and none was"
- **[[c28]]** `doc` `docs/plans/language-coverage-decisions.md:50` — "10. **Platforms:** Linux, macOS and WSL2. WSL1 and native Windows are refused. The macOS and"
- **[[c30]]** `code` `src/workflow/security-review/handle-security-review-step.ts:353` — "const advisoryEvidence = await collectAdvisories(repoPath, targets);"
- **[[c31]]** `code` `src/workflow/security-review/run-security-review.ts:205` — "export function runSecurityReview("
- **[[c32]]** `code` `src/shared/paths.ts:51` — "tmp:         join(INSRC_DIR, 'tmp'),"
- **[[c33]]** `code` `src/daemon/managed-temp-removal.ts:26` — "const mutationDisabled = 'Managed temp native removal is disabled without a qualified namespace and writer boundary';"
- **[[c34]]** `code` `src/agent/providers/cli-provider.ts:148` — "export const READ_ONLY_SESSION_ANALYZE_TOOLS: readonly string[] = ['mcp__insrc__insrc_analyze', 'mcp__insrc__insrc_analyze_step'];"
- **[[c35]]** `code` `src/config/repo-fields.ts:49` — "readonly group: 'Tracker' | 'Build';"
- **[[c36]]** `code` `src/indexer/file-filter.ts:391` — "export function createFileFilter(repoPath: string): FileFilter {"
- **[[c37]]** `stakeholder` `user correction in chat of the snapshot and scan time targets` — "looks too aggressive, 5mins and 60 secs would be more realistic"

## Citations

- **[[c1]]** `code` `src/workflow/security-review/dependency-advisories.ts:57-76` — "const MANIFEST_FILES: ReadonlyArray<readonly [string, Manager]> = ["
- **[[c3]]** `code` `src/daemon/steps/build-step/validation-checks.ts:52` — "export type ProjectType = 'node' | 'python' | 'go' | 'rust' | 'jvm' | 'unknown';"
- **[[c5]]** `code` `src/workflow/review-round/evidence-provider.ts:24` — "export type EvidenceProviderCategory = 'secret-scan' | 'sast' | 'dependency-sbom' | 'iac-container' | 'language-native';"
- **[[c6]]** `doc` `docs/standalone/complete-language-coverage-across-reviews-E20261202ce5d9546/SPEC.md` — "Unsupported ecosystems or unresolved coverage gaps stop the review."
- **[[c7]]** `prior-artifact` `.insrc/artifacts/DEF-e2b0c8b9b30b6a93.json`
- **[[c9]]** `prior-artifact` `docs/standalone/stop-security-review-from-executing-code-E2026120140704969/S001/LLD.md`
- **[[c17]]** `stakeholder` `user decision in chat that the security review needs no legacy support` — "review is disabled, no one calls the security review till the review orchestration is built. No legacy support needed"
- **[[c18]]** `stakeholder` `user direction in chat on the review scope` — "a security review needs to have a defined scope, maybe setup a temp working tree if required. multiple agents can be working in parallel so changes can overlap"
- **[[c19]]** `stakeholder` `user direction in chat on indexing` — "the code changeed in the working branch should already be indexed. the only thing that needs to be done is translating the file names to the working tree path. do not index working trees."
- **[[c20]]** `doc` `docs/plans/language-coverage-decisions.md:26` — "4. **Uncommitted lockfiles** are read only when the request names them. Otherwise a language"
- **[[c21]]** `stakeholder` `user direction in chat on skipped folders` — "use gitignore to decide on dirs to skip for security reviews across the project"
- **[[c22]]** `stakeholder` `user direction in chat on the sandbox under Windows Subsystem for Linux` — "this needs to be handled for WSL"
- **[[c23]]** `doc` `docs/plans/language-coverage-decisions.md:62` — "14. **Private name patterns.** Each repository may list name patterns (for example"
- **[[c24]]** `doc` `docs/plans/language-coverage-decisions.md:71` — "16. **Cancellable.** Cancelling ends a running build tool and sends no further requests (a"
- **[[c25]]** `doc` `docs/plans/language-coverage-decisions.md:77` — "18. A language is declared complete only when every acceptance case passed and none was"
- **[[c28]]** `doc` `docs/plans/language-coverage-decisions.md:50` — "10. **Platforms:** Linux, macOS and WSL2. WSL1 and native Windows are refused. The macOS and"
- **[[c30]]** `code` `src/workflow/security-review/handle-security-review-step.ts:353` — "const advisoryEvidence = await collectAdvisories(repoPath, targets);"
- **[[c31]]** `code` `src/workflow/security-review/run-security-review.ts:205` — "export function runSecurityReview("
- **[[c32]]** `code` `src/shared/paths.ts:51` — "tmp:         join(INSRC_DIR, 'tmp'),"
- **[[c33]]** `code` `src/daemon/managed-temp-removal.ts:26` — "const mutationDisabled = 'Managed temp native removal is disabled without a qualified namespace and writer boundary';"
- **[[c34]]** `code` `src/agent/providers/cli-provider.ts:148` — "export const READ_ONLY_SESSION_ANALYZE_TOOLS: readonly string[] = ['mcp__insrc__insrc_analyze', 'mcp__insrc__insrc_analyze_step'];"
- **[[c35]]** `code` `src/config/repo-fields.ts:49` — "readonly group: 'Tracker' | 'Build';"
- **[[c36]]** `code` `src/indexer/file-filter.ts:391` — "export function createFileFilter(repoPath: string): FileFilter {"
- **[[c37]]** `stakeholder` `user correction in chat of the snapshot and scan time targets` — "looks too aggressive, 5mins and 60 secs would be more realistic"
