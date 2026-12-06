<!-- insrc:artifact HLD-ceb5eb0d010941f0 -->

# HLD: language-owned-coverage-foundation-reviews

## Summary

**Tracker:** [insors-ai/insrc#531](https://github.com/insors-ai/insrc/issues/531)

Each language is a module inside the daemon that must implement every handler: it says which files are its own, which patterns find them, which tool versions apply, how its dependencies are read and how it is type-checked and tested. A shared pipeline takes no language decision: it asks every language, accounts for every file, looks up advisories for public packages, reports, and fails the review when anything is not covered. A security review runs this over a private copy of a stated scope.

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

> See **DEF-ceb5eb0d010941f0** § 1. Problem

## 2. Framework summary

A language is registered as a LanguageUnit: a validated description plus required handlers, held in one shipped registry that refuses a unit lacking any required part. The shared framework decides nothing about languages. Each language inspects the tools and versions in use, produces its own search patterns where it needs to (building its own model prompt), answers whether a file is relevant, claims its projects, reads their dependency graphs and compares its versions. The framework stores generated patterns and approvals in the repository's own settings entry, holds a project whose new patterns would drop files the defaults match until the user approves, and accounts for every file in scope: claimed by a language, ignored, in a folder it must not enter, or matched by a user-approved not-source pattern. Anything else fails the review. Project tooling runs only in a permission-gated sandbox, only public-registry coordinates are sent to the advisory service, and the security review runs the whole pipeline over a private copy of the latest commit plus the named files. The build gate, package tool and analyzer read the same registry once TypeScript support is fully built.

## 3. Architecture shape

Layers, from the language outwards. (1) Languages and registry (reworking the module under src/workflow/language-coverage): one description and one set of handlers per language; the shipped list is empty until a language epic adds one; a refused unit in the shipped list is itself a coverage failure. (2) Pattern settlement: asks each language to inspect tool versions (machine tools run from outside the repository, pinned versions read as text, the repository's own tool only through the sandbox when permitted), reuses stored patterns for a tool version or lets the language generate new ones through a model service, checks every pattern is valid, and holds a scope whose generated patterns miss files its defaults match until the user approves. (3) Gathering and accounting: one top-down walk that never follows links; it applies the repository's .gitignore files (a folder holding committed files is never skipped for being ignored), never enters source-control folders, skips a folder a language declares only inside that language's own projects, asks every language about every file, and runs each graph handler within its declared time limit. Where another language shares a project that holds such a folder, it is asked about the files inside, and those no language claims are recorded as skipped and named. A link that leads outside the repository, cannot be resolved, leads into a skipped folder or is named like a file a language looks for is a gap that fails the review, except an uncommitted ignored link, which is skipped and named. (4) Report and stop decision: both read the same coverage ledger, so nothing can be reported one way and judged another. (5) Two services beside the gatherer: the tooling gate, which supplies a sandboxed session over a given root only when the registered repository permits it and the platform is proven, and the advisory client, which classifies each dependency by where it came from and sends only public coordinates. (6) The snapshot builder writes the latest commit's objects byte for byte, without a checkout, then the named files as they are now, into an owner-only folder under the daemon's temporary folder, records what it left out and removes the folder when the review ends. It is not a linked git working tree and is never indexed. (7) The audit runner joins layers 1 to 5 over the snapshot's root while reading settings from the registered repository, and returns complete or stopped. The security review step handler builds the snapshot, runs the audit, runs the code rounds over the snapshot only after a complete audit, translating paths to the registered repository's graph, keeps a record of a failed review in the repository, and removes the snapshot. It no longer calls the previous dependency audit. (8) The build gate, package tool and analyzer switch to the registry only after TypeScript support is fully built. Each type a contract names is defined in a contract of the same Story or of a Story it depends on.

## 4. Diagrams

- [ER model](./er-model.html)
- [Sequence diagram](./sequence-diagram.html)

## 5. Shared contracts

### 5.1 sc1: Language unit and handlers

**Owner Story:** `s1`
**Consumed by:** `s2`, `s3`, `s4`, `s6`, `s7`, `s9`, `s10`, `s11`

**Purpose:** The one description of a language and the handlers it must implement, so every language decision is made by the language. Also the base types later Stories share: pattern sets, the read-only file view, tool probing, tooling sessions, the model service and the registry.

**Interface sketch (type-level):**

```
interface PatternGroup { readonly groupId: string; readonly role: 'source' | 'manifest' | 'lockfile' | 'test' | 'other'; readonly defaults: readonly string[] }   // regular-expression sources over a repository-relative '/' path
interface ProjectKindDescriptor { readonly projectKind: string; readonly graphSource: 'files' | 'tooling'; readonly graphTimeoutMs: number }
interface ReadableFormat { readonly fileKind: string; readonly versions: readonly string[] }
interface CommandDefault { readonly tool: string; readonly version: string; readonly typecheck: readonly string[] | null; readonly test: readonly string[] | null; readonly resultFormat: 'tap' | 'exit-code' }
interface LanguageDescriptor {
  readonly languageId: string;
  readonly schemaVersion: number;
  readonly patternGroups: readonly PatternGroup[];      // the 'test' role is the one statement of test-file naming
  readonly neverEnteredFolders: readonly string[];      // folder names; apply inside this language's own projects only
  readonly lockfileLookalikes: readonly string[];       // regular-expression sources over a file name
  readonly readableFormats: readonly ReadableFormat[];
  readonly projects: readonly ProjectKindDescriptor[];
  readonly commandDefaults: readonly CommandDefault[];  // listed tool versions only
  readonly versionScheme: VersionSchemeId;              // sc3
}
interface GroupPatterns { readonly groupId: string; readonly patterns: readonly string[]; readonly origin: 'default' | 'generated' }
interface PatternSet { readonly languageId: string; readonly directory: string; readonly toolVersionKey: string; readonly groups: readonly GroupPatterns[] }
interface RepositoryFiles { list(directory: string): readonly string[]; read(path: string): Promise<string> }   // relative paths, read-only; directory names end in '/'
interface ChangeSet { readonly changed: readonly string[]; readonly removed: readonly string[] }
interface ClaimedProject { readonly languageId: string; readonly projectKind: string; readonly directory: string; readonly manifests: readonly string[]; readonly lockfiles: readonly string[] }
interface ToolingRequest { readonly program: string; readonly args: readonly string[]; readonly timeoutMs: number }
interface ToolingResult { readonly exitCode: number | null; readonly stdout: string; readonly stderr: string; readonly timedOut: boolean }
interface ToolingSession { readonly workspace: string; run(request: ToolingRequest): Promise<ToolingResult>; close(): Promise<{ readonly checkoutUnchanged: boolean }> }
interface ToolingRefusal { readonly reason: 'permission-off' | 'setting-unreadable' | 'unavailable'; readonly detail: string }
interface ToolingSessionProvider { sessionFor(directory: string, signal?: AbortSignal): Promise<ToolingSession | ToolingRefusal> }
interface ToolProbe { machine(request: ToolingRequest): Promise<ToolingResult>; repository(directory: string): Promise<ToolingSession | ToolingRefusal> }   // machine runs outside the repository
interface InspectedTool { readonly name: string; readonly version: string | null; readonly from: 'machine' | 'pinned' | 'repository' }
interface ToolInspection { readonly directory: string; readonly toolVersionKey: string; readonly tools: readonly InspectedTool[] }
interface PatternModel { ask(prompt: string, responseSchema: object): Promise<unknown> }
interface GeneratedGroup { readonly groupId: string; readonly patterns: readonly string[] }
interface LanguageHandlers {
  inspectTools(files: RepositoryFiles, probe: ToolProbe): Promise<readonly ToolInspection[]>;
  generatePatterns(inspection: ToolInspection, defaults: readonly PatternGroup[], files: RepositoryFiles, model: PatternModel): Promise<readonly GeneratedGroup[] | null>;   // null: the defaults serve this version
  searchPatterns(files: RepositoryFiles, sets: readonly PatternSet[]): Promise<readonly { readonly groupId: string; readonly pattern: string }[]>;
  relevantFiles(changes: ChangeSet, files: RepositoryFiles, sets: readonly PatternSet[]): Promise<readonly string[]>;
  isRelevant(path: string, files: RepositoryFiles, sets: readonly PatternSet[]): Promise<boolean>;
  claimProjects(directory: string, files: RepositoryFiles, sets: readonly PatternSet[]): Promise<readonly ClaimedProject[]>;
  readGraph(project: ClaimedProject, files: RepositoryFiles, sets: readonly PatternSet[]): Promise<GraphOutcome>;   // sc3
  resolveWithTooling?(project: ClaimedProject, session: ToolingSession): Promise<GraphOutcome>;   // required when a project kind's graphSource is 'tooling'
  compareVersions?(a: string, b: string): VersionOrder;   // required when the version scheme is not one the framework provides
}
interface LanguageUnit { readonly descriptor: LanguageDescriptor; readonly handlers: LanguageHandlers }
interface RegistrationRefusal { readonly languageId: string; readonly missing: readonly string[]; readonly inconsistent: readonly string[] }
type RegistrationOutcome = { readonly registered: true; readonly languageId: string } | { readonly registered: false; readonly refusal: RegistrationRefusal };
interface LanguageRegistry { register(unit: LanguageUnit): RegistrationOutcome; units(): readonly LanguageUnit[]; refusals(): readonly RegistrationRefusal[] }
interface LanguageRegistryFactory { empty(): LanguageRegistry; shipped(): LanguageRegistry }
```

**Assumptions cited:** [[c26]] [[c33]]

### 5.2 sc2: Coverage ledger vocabulary

**Owner Story:** `s1`
**Consumed by:** `s2`, `s3`, `s4`, `s5`, `s6`, `s7`, `s9`, `s10`, `s11`

**Purpose:** The one set of states and causes every outcome is recorded in, including what was skipped, what is held for approval, what is unaccounted and which generated patterns were used.

**Interface sketch (type-level):**

```
type CoverageCause =
  | 'file-unaccounted' | 'language-not-supported' | 'unit-failed' | 'walk-incomplete' | 'link-not-followed'
  | 'patterns-held' | 'patterns-unavailable' | 'graph-not-established' | 'tooling-refused'
  | 'format-not-readable' | 'lockfile-unread' | 'lockfile-not-in-scope'
  | 'version-uncomparable' | 'advisory-unavailable' | 'settings-unreadable' | 'declared-limit';
type NotCheckedReason = 'source-not-accessible' | 'git-url' | 'tarball-url' | 'undeclared-proxy' | 'source-undetermined';
type SkipReason = 'source-control' | 'ignored' | 'never-entered' | 'snapshot-left-out' | 'approved-not-source';
interface EntryBase { readonly languageId: string | null; readonly path: string; readonly subject: string }
type CoverageEntry =
  | (EntryBase & { readonly state: 'audited' | 'in-repository' })
  | (EntryBase & { readonly state: 'skipped'; readonly skip: SkipReason; readonly detail: string })
  | (EntryBase & { readonly state: 'not-checked'; readonly cause: 'declared-limit'; readonly notCheckedReason: NotCheckedReason; readonly registryHost?: string; readonly detail: string; readonly toResolve: string })
  | (EntryBase & { readonly state: 'unaccounted' | 'held' | 'unavailable' | 'refused' | 'failed'; readonly cause: Exclude<CoverageCause, 'declared-limit'>; readonly detail: string; readonly toResolve: string });
interface GeneratedPatternUse { readonly languageId: string; readonly directory: string; readonly toolVersionKey: string; readonly groupId: string; readonly patterns: readonly string[] }
interface CoverageLedger { readonly entries: readonly CoverageEntry[]; readonly generatedPatterns: readonly GeneratedPatternUse[] }
```

**Assumptions cited:** [[c33]] [[c34]]

### 5.3 sc3: Coordinate, source, graph and version model

**Owner Story:** `s1`
**Consumed by:** `s2`, `s4`, `s7`, `s9`, `s10`

**Purpose:** How a resolved dependency is identified and where it came from, what a graph handler answers including the inputs it could not read, and how versions are compared, including 'uncomparable'.

**Interface sketch (type-level):**

```
type SourceKind = 'public-registry' | 'declared-mirror' | 'other-registry' | 'git-url' | 'tarball-url' | 'local-path' | 'workspace' | 'undetermined';
type VersionSchemeId = 'semver' | 'pep440' | 'go-module' | 'maven' | 'nuget' | 'gem' | 'custom';   // semver, go-module and custom are provided here
interface Coordinate { readonly ecosystem: string; readonly name: string; readonly version: string }   // ecosystem: the advisory service's name
interface ResolvedDependency { readonly coordinate: Coordinate; readonly direct: boolean; readonly source: SourceKind; readonly registryHost?: string }
interface UnreadInput { readonly path: string; readonly why: 'lockfile-lookalike' | 'format-not-listed' | 'not-understood' | 'lockfile-not-in-scope'; readonly statedVersion?: string }
interface GraphOutcome { readonly established: boolean; readonly dependencies: readonly ResolvedDependency[]; readonly unread: readonly UnreadInput[]; readonly reason?: string }
type VersionOrder = 'less' | 'equal' | 'greater' | 'uncomparable';
interface VersionComparers { comparerFor(unit: LanguageUnit): (a: string, b: string) => VersionOrder }
interface VersionComparersFactory { create(): VersionComparers }
```

**Assumptions cited:** [[c10]] [[c11]] [[c23]]

### 5.4 sc4: Per-repository review settings

**Owner Story:** `s1`
**Consumed by:** `s2`, `s3`, `s4`, `s6`, `s7`, `s9`, `s10`, `s11`

**Purpose:** The one typed record of what a repository's owner has permitted, declared and approved, and of the patterns generated for it, with one writer. It is owned by the first Story because Stories in separate branches read and change it.

**Interface sketch (type-level):**

```
interface MirrorDeclaration { readonly registryHost: string; readonly mirrorOf: 'public-registry' }
interface ProvenanceSetting { readonly mirrors: readonly MirrorDeclaration[]; readonly privateNamePatterns: readonly string[] }
interface NotSourceApproval { readonly pattern: string; readonly approvedAt: string; readonly reason?: string }
interface LeftOverFiles { readonly groupId: string; readonly files: readonly string[] }
interface StoredPatternVersion { readonly toolVersionKey: string; readonly groups: readonly GroupPatterns[]; readonly generatedAt: string; readonly state: 'active' | 'held'; readonly leftOver: readonly LeftOverFiles[]; readonly approvedAt?: string }
interface LanguagePatternRecord { readonly languageId: string; readonly defaultsDigest: string; readonly versions: readonly StoredPatternVersion[] }
interface ReviewSettings { readonly allowProjectTooling: boolean; readonly provenance: ProvenanceSetting; readonly notSource: readonly NotSourceApproval[]; readonly languages: readonly LanguagePatternRecord[] }   // every field defaults to off or empty
interface SettingUnreadable { readonly unreadable: true; readonly detail: string }
type ReviewSettingsChange =
  | { readonly kind: 'set-tooling-permission'; readonly allow: boolean }
  | { readonly kind: 'set-provenance'; readonly provenance: ProvenanceSetting }
  | { readonly kind: 'set-not-source'; readonly approvals: readonly NotSourceApproval[] }
  | { readonly kind: 'put-patterns'; readonly languageId: string; readonly defaultsDigest: string; readonly version: StoredPatternVersion }
  | { readonly kind: 'approve-patterns'; readonly languageId: string; readonly toolVersionKey: string };
interface ReviewSettingsStore { read(repoPath: string): ReviewSettings | SettingUnreadable; apply(repoPath: string, change: ReviewSettingsChange): Promise<{ readonly ok: true } | { readonly ok: false; readonly detail: string }> }   // repoPath: the registered repository; the daemon is the only writer
interface ReviewSettingsStoreFactory { create(): ReviewSettingsStore }
```

**Assumptions cited:** [[c29]] [[c30]] [[c34]]

### 5.5 sc5: Tooling permission gate

**Owner Story:** `s2`
**Consumed by:** `s3`, `s4`, `s6`, `s9`, `s10`, `s11`

**Purpose:** The per-repository permission, off by default, and the sandboxed tooling sessions over a given root, on proven platforms only.

**Interface sketch (type-level):**

```
type ToolingPlatform = 'linux' | 'macos' | 'wsl2';
interface ToolingScope { readonly settingsRepo: string; readonly root: string }   // the registered repository, and the tree the private copy is made from
interface PermissionGate extends ToolingSessionProvider { readonly permitted: boolean | SettingUnreadable }
interface PermissionGateFactory { forScope(scope: ToolingScope): PermissionGate; provenPlatforms(): readonly ToolingPlatform[] }
interface PermissionGateFactoryProvider { create(parts: { readonly settings: ReviewSettingsStore }): PermissionGateFactory }
```

**Assumptions cited:** [[c6]] [[c21]]

### 5.6 sc6: Pattern settlement

**Owner Story:** `s3`
**Consumed by:** `s4`, `s6`, `s9`, `s10`, `s11`

**Purpose:** How the patterns in force for a language in a repository are decided: tool inspection, reuse of stored patterns, generation, validity checks, and the hold when files the defaults match would drop out.

**Interface sketch (type-level):**

```
interface SettleRequest { readonly settingsRepo: string; readonly root: string; readonly unit: LanguageUnit; readonly tooling: ToolingSessionProvider; readonly mode: 'settle' | 'stored-only' | 'regenerate'; readonly signal?: AbortSignal }
interface SettledScope { readonly directory: string; readonly set: PatternSet; readonly status: 'ready' | 'held' | 'unavailable'; readonly leftOver: readonly LeftOverFiles[]; readonly detail?: string }
interface PatternSettler { settle(request: SettleRequest): Promise<readonly SettledScope[]> }   // rejects when cancelled
interface PatternSettlerFactory { create(parts: { readonly settings: ReviewSettingsStore; readonly model: PatternModel }): PatternSettler }
```

**Assumptions cited:** [[c27]] [[c28]] [[c29]] [[c30]]

### 5.7 sc7: Gathering and file accounting

**Owner Story:** `s4`
**Consumed by:** `s9`, `s10`, `s11`

**Purpose:** How a whole root is walked, claimed and run: every language is asked, no order decides anything, skip, ignore and link rules are applied, every file ends accounted or unaccounted, a failed or over-time language is recorded and a call can be cancelled.

**Interface sketch (type-level):**

```
// 'gitignore': the root is a git working tree and its .gitignore files apply; 'none': no .gitignore rules, as for a review snapshot. The other skip and link rules apply to both
interface GatherRequest { readonly settingsRepo: string; readonly root: string; readonly ignoreRules: 'gitignore' | 'none'; readonly patterns: 'settle' | 'stored-only'; readonly graphs: boolean; readonly signal?: AbortSignal }
interface ProjectGraph { readonly project: ClaimedProject; readonly graph: GraphOutcome }
interface UnitRun { readonly languageId: string; readonly scopes: readonly SettledScope[]; readonly projects: readonly ClaimedProject[]; readonly graphs: readonly ProjectGraph[]; readonly outcome: 'completed' | 'failed' | 'could-not-run'; readonly failure?: string }
interface GatherResult { readonly units: readonly UnitRun[]; readonly ledger: CoverageLedger }
interface Gatherer { gather(request: GatherRequest): Promise<GatherResult> }   // rejects when cancelled
interface GathererFactory { create(parts: { readonly registry: LanguageRegistry; readonly settings: ReviewSettingsStore; readonly settler: PatternSettler; readonly gates: PermissionGateFactory }): Gatherer }
```

**Assumptions cited:** [[c33]] [[c34]] [[c42]] [[c43]]

### 5.8 sc8: Coverage report

**Owner Story:** `s5`
**Consumed by:** `s6`, `s9`, `s10`

**Purpose:** The single report section built from a coverage ledger, naming skipped content and generated patterns, counting what was not checked per undeclared registry host, and the one way repository and service text is shown.

**Interface sketch (type-level):**

```
type CoverageHeading = 'audited' | 'in-repository' | 'skipped' | 'not-checked' | 'unaccounted' | 'held' | 'unavailable' | 'refused' | 'failed';
interface RegistryTally { readonly host: string; readonly notChecked: number; readonly howToDeclare: string }
interface CoverageSection { readonly allCovered: boolean; readonly groups: readonly { readonly heading: CoverageHeading; readonly entries: readonly CoverageEntry[] }[]; readonly registries: readonly RegistryTally[]; readonly generatedPatterns: readonly GeneratedPatternUse[] }
interface CoverageReporter { build(ledger: CoverageLedger): CoverageSection; render(section: CoverageSection): string; plainText(value: string): string }
interface CoverageReporterFactory { create(): CoverageReporter }
```

**Assumptions cited:** [[c33]] [[c43]]

### 5.9 sc9: Stop decision

**Owner Story:** `s6`
**Consumed by:** `s9`, `s10`

**Purpose:** The one rule that turns a coverage ledger into complete or a named failure, with what would resolve each reason. There is no setting that weakens it.

**Interface sketch (type-level):**

```
type StopCause = Exclude<CoverageCause, 'declared-limit'>;
type ResolveBy =
  | { readonly kind: 'change-setting'; readonly setting: 'tooling-permission' | 'provenance' | 'not-source' }
  | { readonly kind: 'approve-patterns'; readonly languageId: string; readonly toolVersionKey: string }
  | { readonly kind: 'change-repository' }
  | { readonly kind: 'needs-language-support' }
  | { readonly kind: 'retry' };
interface StopReason { readonly cause: StopCause; readonly subject: string; readonly path: string; readonly missing: string; readonly toResolve: string; readonly resolveBy: readonly ResolveBy[] }
type CoverageDecision = { readonly kind: 'complete'; readonly limits: readonly CoverageEntry[] } | { readonly kind: 'stopped'; readonly stops: readonly StopReason[] };
interface StopEvaluator { evaluate(ledger: CoverageLedger): CoverageDecision }
interface StopEvaluatorFactory { create(): StopEvaluator }
```

**Assumptions cited:** [[c33]] [[c12]]

### 5.10 sc10: Advisory client

**Owner Story:** `s7`
**Consumed by:** `s9`, `s10`

**Purpose:** The one path advisories are looked up through: it classifies every dependency with the repository's declared mirrors and private name patterns, sends only public coordinates, gives every dependency exactly one outcome and can be cancelled.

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
interface AdvisoryClient { lookup(unit: LanguageUnit, dependencies: readonly ResolvedDependency[], provenance: ProvenanceSetting, signal?: AbortSignal): Promise<readonly AdvisoryResult[]> }   // one result per dependency, in order; rejects when cancelled
interface AdvisoryTransport { send(url: string, init: { readonly method: 'GET' | 'POST'; readonly body?: string }, signal: AbortSignal): Promise<{ readonly status: number; readonly body: string }> }
interface AdvisoryClientFactory { create(parts: { readonly transport: AdvisoryTransport; readonly comparers: VersionComparers; readonly now: () => number }): AdvisoryClient }
```

**Assumptions cited:** [[c7]] [[c10]] [[c11]] [[c18]]

### 5.11 sc11: Review snapshot

**Owner Story:** `s8`
**Consumed by:** `s9`, `s10`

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

**Assumptions cited:** [[c14]] [[c15]]

### 5.12 sc12: Audit runner

**Owner Story:** `s9`
**Consumed by:** `s10`

**Purpose:** The security review's only dependency audit: it gathers the snapshot, looks up advisories, merges every outcome and the snapshot's left-out content into one ledger, reports and decides, using the registered repository's settings, and can be cancelled.

**Interface sketch (type-level):**

```
interface AuditRequest { readonly snapshot: ReviewSnapshot }   // settings come from snapshot.repoPath, content from snapshot.root
interface AuditScope { readonly commit: string; readonly named: readonly NamedFile[] }
type AuditOutcome =
  | { readonly kind: 'complete'; readonly scope: AuditScope; readonly coverage: CoverageSection; readonly advisories: readonly AdvisoryResult[]; readonly limits: readonly CoverageEntry[] }
  | { readonly kind: 'stopped'; readonly scope: AuditScope; readonly coverage: CoverageSection; readonly stops: readonly StopReason[] };
interface AuditRunner { run(request: AuditRequest, signal?: AbortSignal): Promise<AuditOutcome> }   // rejects when cancelled
interface AuditRunnerParts {
  readonly registry: LanguageRegistry; readonly settings: ReviewSettingsStore; readonly gatherers: GathererFactory; readonly settler: PatternSettler;
  readonly gates: PermissionGateFactory; readonly advisories: AdvisoryClient; readonly evaluator: StopEvaluator; readonly reporter: CoverageReporter;
}
interface AuditRunnerFactory { create(parts: AuditRunnerParts): AuditRunner }
```

**Assumptions cited:** [[c6]] [[c12]] [[c13]] [[c19]] [[c20]]

### 5.13 sc13: Shared acceptance suite

**Owner Story:** `s10`

**Purpose:** The one set of cases each language epic runs against its own examples; a language is declared complete only when every case passed and none was skipped.

**Interface sketch (type-level):**

```
interface AcceptanceFixture { readonly ecosystem: string; readonly repositoryRoot: string; readonly needsTool?: string; readonly needsModel?: boolean }
interface AcceptanceCaseResult { readonly caseId: string; readonly status: 'passed' | 'failed' | 'skipped'; readonly detail: string }
interface AcceptanceReport { readonly languageId: string; readonly results: readonly AcceptanceCaseResult[]; readonly declaredComplete: boolean }   // true only when every result passed
interface AcceptanceSuite { run(unit: LanguageUnit, fixtures: readonly AcceptanceFixture[], parts: AuditRunnerParts): Promise<AcceptanceReport> }
interface AcceptanceSuiteFactory { create(): AcceptanceSuite }
```

**Assumptions cited:** [[c20]] [[c32]]

## 6. Story boundaries

### 6.1 Story STORY-ceb5eb0d010941f0-s1

**Owns:** `sc1`, `sc2`, `sc3`, `sc4`

Reworking the existing module and its draft test units to the handler contract, including removal of the shared marker catalogue and any shared file-name rule; the description schema and its checker; the registry's refusal messages; the shipped list of units; the schema-version rule; the semver, Go module and custom orderings; how the review settings record is stored under the repository's own entry in the daemon's settings file, validated on read and written on the existing serialised writer queue with a new typed writer beside the flat key writer.

### 6.2 Story STORY-ceb5eb0d010941f0-s2

**Owns:** `sc5`
**Depends on:** `sc1`, `sc2`, `sc3`, `sc4`

The private copy tooling runs in and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms and how each platform is proven on a real machine before it is recorded, cancellation and the guidance for enabling permission.

### 6.3 Story STORY-ceb5eb0d010941f0-s3

**Owns:** `sc6`
**Depends on:** `sc1`, `sc2`, `sc4`, `sc5`

Running machine tools from outside the repository and reading pinned versions; the model service behind PatternModel and which model role it uses; the check that each generated pattern is a valid, bounded pattern; the comparison of default and generated matches and the hold; when new patterns are generated; and the trial of generation against a real model that must succeed before generated patterns are relied on, with the design reworked if it fails.

### 6.4 Story STORY-ceb5eb0d010941f0-s4

**Owns:** `sc7`
**Depends on:** `sc1`, `sc2`, `sc3`, `sc4`, `sc5`, `sc6`

How the walk visits a root; how the .gitignore and committed-file rules, the source-control folders, the per-project never-entered folders and the link rules are applied and recorded; how projects found only by generated patterns are settled before they are checked; how approved not-source patterns are matched; how a handler is guarded, bounded in time, abandoned and cancelled.

### 6.5 Story STORY-ceb5eb0d010941f0-s5

**Owns:** `sc8`
**Depends on:** `sc2`

The rules that put each entry under exactly one heading, heading wording, the per-host tally, the naming of skipped content and generated patterns, the all-covered line, the rendered text and its escaping.

### 6.6 Story STORY-ceb5eb0d010941f0-s6

**Owns:** `sc9`
**Depends on:** `sc1`, `sc2`, `sc4`, `sc5`, `sc6`, `sc8`

Which causes stop and which are declared limits, the wording of what is missing, and the Review settings surface in both IDE clients that shows permission, mirrors, private name patterns, approved not-source patterns and pending pattern approvals together, lets the user change them and ask for regeneration, and is the only way a person records an approval.

### 6.7 Story STORY-ceb5eb0d010941f0-s7

**Owns:** `sc10`
**Depends on:** `sc1`, `sc2`, `sc3`, `sc4`

The advisory service and batching, the source-to-outcome rules including private name patterns and how an undeclared registry is explained, matching a version against a range with the language's comparer, retry, timeout and cancellation.

### 6.8 Story STORY-ceb5eb0d010941f0-s8

**Owns:** `sc11`

How the commit's objects are written without a checkout; how links, submodules and large-file pointers are materialised or recorded as unavailable; how named files are checked and copied; how left-out content is listed; where the folder lives and how abandoned ones are removed; keeping the registered repository's path on the copy so that repository's settings apply; keeping the freshness pause for named files; the translation of the analyze tools' paths and the confirmation of findings against the snapshot's files.

### 6.9 Story STORY-ceb5eb0d010941f0-s9

**Owns:** `sc12`
**Depends on:** `sc1`, `sc10`, `sc11`, `sc2`, `sc3`, `sc4`, `sc5`, `sc6`, `sc7`, `sc8`, `sc9`

The order of the audit; how each advisory outcome and each left-out path becomes a ledger entry; changing the review rounds and report to run on the snapshot and take a complete audit; the failed answer and the record kept in the repository; cancellation through the step; and removing the handler's call to the previous collector, with no flag. The previous collector stays in the repository unused by the review.

### 6.10 Story STORY-ceb5eb0d010941f0-s10

**Owns:** `sc13`
**Depends on:** `sc1`, `sc10`, `sc11`, `sc12`, `sc2`, `sc3`, `sc4`, `sc5`, `sc6`, `sc7`, `sc8`, `sc9`

The case list and example layout with its required cases, how a missing tool, model or service makes a case skipped, the rule that completeness needs every case passed, the check that no credential reaches a generation prompt, the stand-in advisory transport and the report language epics attach to their approvals.

### 6.11 Story STORY-ceb5eb0d010941f0-s11

**Depends on:** `sc1`, `sc2`, `sc4`, `sc5`, `sc6`, `sc7`

Switching the build gate, package tool and analyzer to the registry after TypeScript support is fully built: asking the tool's version in the repository and using that version's listed commands, running each language's typecheck and tests where languages share a folder, per-language command settings that override them, keeping explicitly set commands, the package tool's error for an unsupported language, the analyzer's unknown test status, and the tests that pin today's behaviour until the switch.

## 7. Non-functional targets

- **Performance:** Targets to be confirmed by measurement in the Story designs: a snapshot of a 50,000-file repository is written within 5 minutes and gathering it, without graph handlers or model calls, completes within 60 seconds on a developer machine. Advisory requests carry at most 100 coordinates, run one at a time, and one unanswered within 60 seconds is unavailable. Each graph handler is bounded by the limit its description declares. Model calls run one at a time and only when a tool version needs new patterns. A failure is never traded for a faster pass.
- **Security:** Only public-registry coordinates leave the machine through the advisory service, never a name matching the repository's private patterns. What a generation prompt contains is each language's choice; keeping credentials out of it is its obligation, checked by the acceptance suite. Project code runs only in a sandbox from the permission gate, off by default, on a platform recorded as proven; it cannot read home folders, other disks or shares, including Windows drives, or start Windows programs, and the network stays shared. Language handlers are insrc's own code and are not sandboxed. No agent-facing tool writes the tooling permission or an approval. The snapshot is an owner-only folder outside the repository, written from raw objects so no repository filter runs or alters content. The walk follows no links. An unreadable settings record fails the review.
- **Observability:** The report states the commit, the named files, everything skipped and every generated pattern used; every outcome not audited is a ledger entry with a cause and what would resolve it; every failure names what is missing and is kept as a record; every language run records whether it completed, failed or could not run.
- **Durability:** The description carries a schema version from its first release. Review settings live in the repository's own entry, written only by the daemon through one serialised, verified writer; an older daemon keeps the keys it does not know. Approvals are tied to a tool version and survive restarts. Abandoned snapshots are removed later; review records stay in the registered repository.

## 8. Rollout

**Phase A: the language contract**

**Stories:** `s1`

Every other contract names its types, and it owns the coverage vocabulary, the dependency model and the review settings record that Stories in separate branches use.

**Backward compat:** The module being reworked has no importers outside itself and the shipped language list stays empty. The new settings record is an added key; absent means off and empty, and an older daemon keeps keys it does not know.

**Phase B: independent services**

**Stories:** `s2`, `s7`, `s8`

The tooling gate and the advisory client need only the language contract, and the snapshot needs nothing from the Epic. s2 comes before pattern settlement, which asks the repository's own tool through it.

**Backward compat:** Nothing calls them yet. The security review keeps its present behaviour until Phase E.

**Phase C: patterns and file accounting**

**Stories:** `s3`, `s4`

Settlement decides which patterns are in force, and gathering needs them before it can say which files are claimed. s3 starts with the trial of generation against a real model.

**Backward compat:** Nothing calls the gatherer yet.

**Phase D: report, failure and settings surface**

**Stories:** `s5`, `s6`

Both read the coverage ledger, and the failure rule names what the report shows. The settings surface needs pending pattern approvals to exist.

**Backward compat:** Adds a Review settings group in both IDE clients without changing existing settings.

**Phase E: the audit goes live**

**Stories:** `s9`

It joins every earlier contract into the security review.

**Backward compat:** From this release every security review fails until each language in its scope is fully supported, and the previous dependency audit is no longer called. This is decided and has no flag; nothing calls the security review today. Existing review records stay readable.

**Phase F: the shared proof**

**Stories:** `s10`

The suite proves a language through settlement, gathering, failure and the whole audit, so it comes after them. Language epics start from it.

**Phase G: other tools stop guessing, after TypeScript**

**Stories:** `s11`

Switching the build gate, package tool and analyzer before a language is fully supported would make every root unclaimed, so it is built and released only after the TypeScript language epic is complete.

**Backward compat:** Until this phase the three behave as today. Commands set in repository settings keep running after it.

**Ordering rationale:** The order follows the Story dependencies and puts each contract's owner before its users. The language contract comes first; the sandbox, advisory client and snapshot can then proceed independently; patterns and accounting need the contract and the sandbox; report and failure need accounting; the audit joins everything; the suite proves it; and the other tools switch only once TypeScript, delivered by its own epic, is complete.

**Risky bits**

| Area | Why | Mitigation |
| :--- | :--- | :--- |
| Sandbox protections on three platforms | No sandbox exists in the repository and none of the protections has been shown on a real machine. | A platform stays refused until its protections are proven on a real machine and recorded; graphs readable from repository files need no sandbox. |
| Model-generated patterns | It is not yet shown that a real model produces patterns reliable enough to follow a new tool version. | s3 trials generation against a real model before generated patterns are relied on, every pattern is checked, files the defaults match are never dropped without approval, and the design is reworked if the trial fails. |
| Accounting for every file in real repositories | With few languages built, real repositories will have long lists of unaccounted files and every review of them fails. | The report groups and names them, and a user can approve not-source patterns in the settings surface; this is accepted behaviour, not a fault to soften. |

## 9. Alternatives considered

### 9.1 a1: In-process language handler modules behind one registry — **CHOSEN**

Each language is a module in the daemon that implements every handler; a fixed staged pipeline asks them and decides nothing about languages itself.

A provider pattern built on the shared language module that already exists. Each language supplies one description plus required handlers: which files of a change set are its own, which search patterns apply to a repository, whether a given file is relevant, how to inspect installed tool versions and produce patterns, how to read its lockfiles and manifests, how to establish the dependency graph, and which commands type-check and test it. A registry refuses a language that lacks any required part. Handlers are ordinary compiled code that runs inside the daemon and receives only narrow framework services: reading the review's files, asking a model, and asking for tooling to run inside the permission-gated sandbox.

The framework is a staged pipeline over those services: fix the scope, settle each language's patterns, account for every file, establish graphs, look up advisories, report, then pass or fail. It merges what languages return and keeps the parts that are not language decisions: ignore rules, user approvals, stored settings, the sandbox, the advisory client and the report. The security review, and later the build gate, package tool and analyzer, call the same registry, so a fact about a language is written once.

**Pros:**
- Reworks the existing contract and registry, which currently have no importers outside their module, so no outside caller has to be migrated for Story s1.
- Handler results are typed values checked at compile time, so a missing required part fails the build as well as registration.
- No new process, protocol or serialisation layer is added to the daemon.
- One registry serves the review, the build gate, the package tool and the analyzer, which is where test naming and commands must be described once.

**Cons:**
- A faulty handler can block or crash the daemon that also runs indexing, unless every handler call is bounded by time and error handling.
- Handlers run with the daemon's own file and network access; the rule that credentials stay out of generation prompts is enforced by the acceptance suite, not by isolation.
- Adding a language needs a daemon release.

**Cost estimate:** L

### 9.2 a2: Declarative language manifests interpreted by a generic engine, with narrow code hooks

A language is mostly data (pattern groups, formats, commands, folders) that one engine interprets, with code only where data cannot express the behaviour.

An interpreter pattern. Each language ships a manifest listing its pattern groups and defaults, never-entered folders, lockfile lookalike patterns, readable format versions and default commands per tool version. A generic engine matches files against that data and stores generated groups beside it. A small set of named code hooks covers what data cannot: inspecting tools, building the generation prompt, reading lockfiles and establishing graphs.

The three handler questions are answered by the engine from the manifest unless a language overrides them with a hook. The rest of the pipeline is the same as in any other shape: accounting, graphs, advisories, report and stop. Consumers read the same manifests.

**Pros:**
- Most of a simple language is added by writing data, and the manifest can be validated against a schema before any code runs.
- Pattern groups, stored generated patterns and defaults share one data shape, which makes comparing a new release's defaults with stored ones direct.

**Cons:**
- The engine decides what the data means (how patterns combine, how project folders bound them), which moves file decisions into the shared framework against the requirement that it takes none.
- Behaviour that differs by tool version needs hooks anyway, so each language ends up split between data and code with two places to test.
- The shared contract already written is code-shaped, so it would be replaced rather than reworked.

**Cost estimate:** L

**Rejected because:** The shared engine would decide which files are relevant, which violates k6, and it is only partial on k7 and k20.

### 9.3 a3: Out-of-process language workers behind a message protocol

Each language runs as its own worker process that answers the handler questions over a versioned protocol.

A language-server style pattern. Each language is a separate program the daemon starts when a review needs it. The framework sends it requests (files of a change set, patterns for a repository, relevance of a file, graph of a project, commands) and receives structured answers. File access, model calls and tooling runs are requests back to the daemon, so a worker holds no authority of its own beyond what it asks for.

The pipeline, stored settings, approvals, advisory client and report stay in the daemon. The acceptance suite drives each worker through the protocol, so a language is proven through exactly the surface the framework uses, and a worker that fails or hangs is ended without affecting the daemon.

**Pros:**
- A faulty or hanging language is ended by ending its process, leaving indexing and other languages unaffected.
- Because every effect is a request to the daemon, the framework can refuse a handler that asks for a file or model call it should not.
- A language could later be shipped or updated apart from the daemon.

**Cons:**
- Adds a protocol, its versioning, process supervision and cancellation on three operating system families before the first language works.
- Every file relevance question for a repository of 50,000 files must be batched across a process boundary.
- Workers of compiled TypeScript still read the file system directly unless they are also sandboxed, so the authority benefit needs the sandbox as well.
- The existing in-process contract and registry would be replaced rather than reworked.

**Cost estimate:** L

**Rejected because:** It meets the delegation requirement but is partial on k13 and adds a protocol and process supervision that no constraint asks for, replacing the contract already written.

## 10. References

- **[[c2]]** `code` `src/daemon/tools/builtins/pkg/index.ts:41-44` — "export type Manager ="
- **[[c3]]** `code` `src/daemon/steps/build-step/validation-checks.ts:52` — "export type ProjectType = 'node' | 'python' | 'go' | 'rust' | 'jvm' | 'unknown';"
- **[[c4]]** `code` `src/analyze/explore/test-locate.ts:47-48` — "const TEST_STEM_RX = /^(test_|spec_)|(_test|_spec)$/i;"
- **[[c6]]** `doc` `docs/standalone/complete-language-coverage-across-reviews-E20261202ce5d9546/SPEC.md` — "Unsupported ecosystems or unresolved coverage gaps stop the review."
- **[[c7]]** `stakeholder` `user confirmation in chat of the converged spec` — "Advisory source: online lookups; only public-registry coordinates are sent"
- **[[c9]]** `code` `src/workflow/security-review/handle-security-review-step.ts:353` — "const advisoryEvidence = await collectAdvisories(repoPath, targets);"
- **[[c10]]** `stakeholder` `user statement in chat while defining 'private package'` — "private packages by this definition doesn't allow access to source, so there's nothing that can be scanned"
- **[[c11]]** `stakeholder` `user decision in chat on git-URL dependencies and private proxies` — "I'd treat them as not checked, because the review shouldn't fetch arbitrary remote code"
- **[[c12]]** `stakeholder` `user decision in chat on when the stop is enforced` — "go with option 1"
- **[[c13]]** `stakeholder` `user decision in chat that the security review needs no legacy support` — "review is disabled, no one calls the security review till the review orchestration is built"
- **[[c14]]** `stakeholder` `user direction in chat on the review scope` — "a security review needs to have a defined scope, maybe setup a temp working tree if required"
- **[[c15]]** `stakeholder` `user direction in chat on indexing` — "the code changeed in the working branch should already be indexed"
- **[[c18]]** `doc` `docs/plans/language-coverage-decisions.md:62` — "**Private name patterns.**"
- **[[c19]]** `doc` `docs/plans/language-coverage-decisions.md:71` — "**Cancellable.**"
- **[[c20]]** `doc` `docs/plans/language-coverage-decisions.md:77` — "A language is declared complete only when every acceptance case passed"
- **[[c21]]** `doc` `docs/plans/language-coverage-decisions.md:50` — "**Platforms:** Linux, macOS and WSL2."
- **[[c23]]** `doc` `docs/plans/language-coverage-decisions.md:171` — "**Unknown file format versions are refused:**"
- **[[c26]]** `doc` `docs/plans/language-coverage-decisions.md:198` — "**The review framework takes no language decisions:**"
- **[[c27]]** `doc` `docs/plans/language-coverage-decisions.md:204` — "**The search regexes find file paths, and follow the installed tools:**"
- **[[c28]]** `doc` `docs/plans/language-coverage-decisions.md:210` — "**How a handler inspects tools:**"
- **[[c29]]** `doc` `docs/plans/language-coverage-decisions.md:216` — "**Pattern groups with defaults:**"
- **[[c30]]** `doc` `docs/plans/language-coverage-decisions.md:222` — "**Files that would drop out hold the review:**"
- **[[c32]]** `doc` `docs/plans/language-coverage-decisions.md:235` — "**Each language builds its own generation prompt:**"
- **[[c33]]** `doc` `docs/plans/language-coverage-decisions.md:241` — "**A language that is not fully supported is an error:**"
- **[[c34]]** `doc` `docs/plans/language-coverage-decisions.md:247` — "**Every file must be accounted for:**"
- **[[c41]]** `code` `src/workflow/language-coverage/registry.ts:19` — "export const SHIPPED_LANGUAGE_UNITS: readonly LanguageUnit[] = Object.freeze([]);"
- **[[c42]]** `stakeholder` `user confirmation in chat of the unresolved-version, narrowed-targets and marker-catalogue choices` — "yes, start with a new define. delete any redundant/superceded artifacts"
- **[[c43]]** `doc` `docs/plans/language-coverage-decisions.md:276` — "**Folders never entered:** (option A) only the source-control folders stay shared; each"
- **[[c44]]** `code` `src/workflow/config/repo-config-store.ts:46` — "export type EntryPatch = Readonly<Record<string, string | boolean | null>>;"
- **[[c45]]** `code` `src/workflow/config/repo-config.ts:82` — "export interface RepoConfigFile {"
- **[[c46]]** `analyze-bundle` `s1.analyzeBundles[0] structural-map: the shared language-coverage module`
- **[[c47]]** `analyze-bundle` `s1.analyzeBundles[1] import.graph: the security review module`
- **[[c48]]** `analyze-bundle` `s1.analyzeBundles[2] how-does-it-work: per-repository settings`
- **[[c49]]** `analyze-bundle` `s1.analyzeBundles[3] search.text: build gate, package tool and analyzer`
- **[[c50]]** `analyze-bundle` `s1.analyzeBundles[4] search.text: no existing sandbox runner`

## Citations

- **[[c2]]** `code` `src/daemon/tools/builtins/pkg/index.ts:41-44` — "export type Manager ="
- **[[c3]]** `code` `src/daemon/steps/build-step/validation-checks.ts:52` — "export type ProjectType = 'node' | 'python' | 'go' | 'rust' | 'jvm' | 'unknown';"
- **[[c4]]** `code` `src/analyze/explore/test-locate.ts:47-48` — "const TEST_STEM_RX = /^(test_|spec_)|(_test|_spec)$/i;"
- **[[c6]]** `doc` `docs/standalone/complete-language-coverage-across-reviews-E20261202ce5d9546/SPEC.md` — "Unsupported ecosystems or unresolved coverage gaps stop the review."
- **[[c7]]** `stakeholder` `user confirmation in chat of the converged spec` — "Advisory source: online lookups; only public-registry coordinates are sent"
- **[[c9]]** `code` `src/workflow/security-review/handle-security-review-step.ts:353` — "const advisoryEvidence = await collectAdvisories(repoPath, targets);"
- **[[c10]]** `stakeholder` `user statement in chat while defining 'private package'` — "private packages by this definition doesn't allow access to source, so there's nothing that can be scanned"
- **[[c11]]** `stakeholder` `user decision in chat on git-URL dependencies and private proxies` — "I'd treat them as not checked, because the review shouldn't fetch arbitrary remote code"
- **[[c12]]** `stakeholder` `user decision in chat on when the stop is enforced` — "go with option 1"
- **[[c13]]** `stakeholder` `user decision in chat that the security review needs no legacy support` — "review is disabled, no one calls the security review till the review orchestration is built"
- **[[c14]]** `stakeholder` `user direction in chat on the review scope` — "a security review needs to have a defined scope, maybe setup a temp working tree if required"
- **[[c15]]** `stakeholder` `user direction in chat on indexing` — "the code changeed in the working branch should already be indexed"
- **[[c18]]** `doc` `docs/plans/language-coverage-decisions.md:62` — "**Private name patterns.**"
- **[[c19]]** `doc` `docs/plans/language-coverage-decisions.md:71` — "**Cancellable.**"
- **[[c20]]** `doc` `docs/plans/language-coverage-decisions.md:77` — "A language is declared complete only when every acceptance case passed"
- **[[c21]]** `doc` `docs/plans/language-coverage-decisions.md:50` — "**Platforms:** Linux, macOS and WSL2."
- **[[c23]]** `doc` `docs/plans/language-coverage-decisions.md:171` — "**Unknown file format versions are refused:**"
- **[[c26]]** `doc` `docs/plans/language-coverage-decisions.md:198` — "**The review framework takes no language decisions:**"
- **[[c27]]** `doc` `docs/plans/language-coverage-decisions.md:204` — "**The search regexes find file paths, and follow the installed tools:**"
- **[[c28]]** `doc` `docs/plans/language-coverage-decisions.md:210` — "**How a handler inspects tools:**"
- **[[c29]]** `doc` `docs/plans/language-coverage-decisions.md:216` — "**Pattern groups with defaults:**"
- **[[c30]]** `doc` `docs/plans/language-coverage-decisions.md:222` — "**Files that would drop out hold the review:**"
- **[[c32]]** `doc` `docs/plans/language-coverage-decisions.md:235` — "**Each language builds its own generation prompt:**"
- **[[c33]]** `doc` `docs/plans/language-coverage-decisions.md:241` — "**A language that is not fully supported is an error:**"
- **[[c34]]** `doc` `docs/plans/language-coverage-decisions.md:247` — "**Every file must be accounted for:**"
- **[[c41]]** `code` `src/workflow/language-coverage/registry.ts:19` — "export const SHIPPED_LANGUAGE_UNITS: readonly LanguageUnit[] = Object.freeze([]);"
- **[[c42]]** `stakeholder` `user confirmation in chat of the unresolved-version, narrowed-targets and marker-catalogue choices` — "yes, start with a new define. delete any redundant/superceded artifacts"
- **[[c43]]** `doc` `docs/plans/language-coverage-decisions.md:276` — "**Folders never entered:** (option A) only the source-control folders stay shared; each"
- **[[c44]]** `code` `src/workflow/config/repo-config-store.ts:46` — "export type EntryPatch = Readonly<Record<string, string | boolean | null>>;"
- **[[c45]]** `code` `src/workflow/config/repo-config.ts:82` — "export interface RepoConfigFile {"
- **[[c46]]** `analyze-bundle` `s1.analyzeBundles[0] structural-map: the shared language-coverage module`
- **[[c47]]** `analyze-bundle` `s1.analyzeBundles[1] import.graph: the security review module`
- **[[c48]]** `analyze-bundle` `s1.analyzeBundles[2] how-does-it-work: per-repository settings`
- **[[c49]]** `analyze-bundle` `s1.analyzeBundles[3] search.text: build gate, package tool and analyzer`
- **[[c50]]** `analyze-bundle` `s1.analyzeBundles[4] search.text: no existing sandbox runner`
