<!-- insrc:artifact HLD-5324e04f06fc2842 -->

# HLD: shared-language-coverage-foundation-reviews

## Summary

**Tracker:** [insors-ai/insrc#484](https://github.com/insors-ai/insrc/issues/484)

Each language is registered as one unit with two parts: a data descriptor for what is declarative (the manifests it claims, how its tests are named and run, how its versions compare, whether its graph is read from files or needs tooling) and hooks for what is not. A shared core runs every unit that claims part of a repository, records what every one of them did in one coverage ledger, and evaluates a stop rule that halts the review when required coverage is missing. One assembly step, owned by its own Story, joins dispatch, advisory lookup, coverage entries and the stop rule for the security review, so a new language adds a unit and fixtures and edits none of them.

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
11. [Open questions](#11-open-questions)

## 1. Problem context

> See **DEF-5324e04f06fc2842** § 1. Problem

## 2. Framework summary

A language is registered as a LanguageUnit: a validated data descriptor plus typed behaviour hooks. A shared core, not any language, owns dispatch (every unit that claims a path runs, with no precedence), the coverage ledger and its vocabulary, the stop evaluator, the public-only advisory client and the per-repo permission gate for running project tooling. The build gate, the package tool, the analyzer and the security review read the descriptor part directly, so data that is data stays out of language code, while resolution through an ecosystem's own tooling, version rules and failure reasons live in each unit's hooks. Required coverage for files in a language with no package ecosystem is by explicit declaration in a per-repo setting that defaults to empty; undeclared files are listed as not recognised and never block. The stop evaluator (s4) only decides; a separate audit runner (s9) is the single place that runs dispatch, looks up advisories for the resolved dependencies, records every outcome as a coverage entry, applies the evaluator and is called by the security review, so no language epic rebuilds that assembly. The stop rule is enforced from its first release with no flag: it applies to the security review, the only review that is live today, which runs only when a user or agent calls it, so no gate depends on it.

## 3. Architecture shape

Six layers. (1) A language registry holds LanguageUnits and refuses a unit whose descriptor fails its schema or whose descriptor and hooks disagree (a descriptor that says a graph needs tooling must carry a tooling hook). (2) A dispatcher walks the repository once, asks every registered unit which paths it claims, runs every unit that claimed something (registration order never matters), and collects one UnitRun per unit, including units that failed. (3) A coverage ledger turns every outcome into CoverageEntry records in one vocabulary (audited, recognised-but-not-audited, not-recognised, not-checked with a reason, unavailable, resolution-refused, failed) and a coverage section is rendered from the ledger. (4) A stop evaluator reads the ledger plus the per-repo required-coverage setting and returns either 'complete' or a stop that names exactly what is missing; private packages and other declared limits never produce a stop. It decides only; it is not wired into any review by s4. (5) Two shared services sit beside the dispatcher: the advisory client, which classifies each resolved dependency by provenance and sends only public-registry coordinates, and the tooling gate, which supplies a ToolingSession to a unit's tooling hook only when the per-repo permission is on and otherwise refuses, with the lockfile-only path unaffected. (6) An audit runner, owned by s9, is the one assembly: it calls the dispatcher, hands the resolved dependencies to the advisory client, folds every advisory outcome into the ledger, renders the coverage section, applies the stop evaluator, and returns either a complete audit or a stop with no findings and no clean verdict. The existing npm, pip-family and cargo collector keeps running unchanged beside it; the audit runner wraps that collector's result into coverage entries instead of replacing it, so those ecosystems are neither lost nor reported as unrecognised. The security review (insrc_security_review_step through its dependency evidence provider) calls the audit runner. The four existing tools read the registry's descriptor part through one repository-contents query (s7). A default ToolingSessionProvider that refuses everything keeps the foundation hermetic before any language epic exists. Every type a contract sketch uses is defined in a contract owned by that Story or by an ancestor of it in the Epic graph: the project, file-access, tooling-session and unreadable-setting types are owned by s1, the common ancestor.

## 4. Diagrams

- [ER model](./er-model.html)

## 5. Shared contracts

### 5.1 sc1: LanguageUnit contract

**Owner Story:** `s1`
**Consumed by:** `s2`, `s4`, `s5`, `s6`, `s7`, `s8`

**Purpose:** The one registered description of a language, plus the base types every later Story shares: the claimed-project record, the repository file view, the tooling-session types and the unreadable-setting marker. Registration refuses an incomplete or inconsistent unit and names the missing part. s9 also consumes it (see the s9 boundary); that consumer is not in the list below because the Define records no dependsOn for s9.

**Interface sketch (type-level):**

```
interface LanguageDescriptor {
  readonly languageId: string;
  readonly schemaVersion: number;
  readonly claims: readonly ClaimRule[];            // manifests, lockfiles, directories this language claims
  readonly skipDirectories: readonly string[];
  readonly projects: readonly ProjectKindDescriptor[];
  readonly testFileNaming: readonly string[];       // regular-expression sources, one per naming convention
  readonly typecheckCommand: readonly string[] | null;
  readonly testCommand: readonly string[] | null;
  readonly resultFormat: 'tap' | 'exit-code';
  readonly versionScheme: VersionSchemeId;          // defined in sc3, same owner
}
interface ClaimRule { readonly fileName: string; readonly kind: 'manifest' | 'lockfile'; readonly projectKind: string }
interface ProjectKindDescriptor {
  readonly projectKind: string;
  readonly graphSource: 'files' | 'tooling';       // read from repository files, or needs the ecosystem's own tooling
  readonly auditable: boolean;                     // false = recognised but not audited
}
interface ClaimedProject {
  readonly languageId: string;
  readonly projectKind: string;
  readonly directory: string;                      // repository-relative
  readonly manifests: readonly string[];
  readonly lockfiles: readonly string[];
}
interface RepositoryFiles {
  list(directory: string): readonly string[];      // repository-relative entries of one directory
  read(path: string): Promise<string>;             // repository-relative, read-only
}
interface LanguageHooks {
  readGraph?(project: ClaimedProject, files: RepositoryFiles): Promise<GraphOutcome>;
  resolveWithTooling?(project: ClaimedProject, session: ToolingSession): Promise<GraphOutcome>;
  compareVersions?(a: string, b: string): VersionOrder;   // only when versionScheme is 'custom'
}
interface LanguageUnit { readonly descriptor: LanguageDescriptor; readonly hooks: LanguageHooks }
interface RegistrationRefusal { readonly languageId: string; readonly missing: readonly string[]; readonly inconsistent: readonly string[] }
type RegistrationOutcome =
  | { readonly registered: true; readonly languageId: string }
  | { readonly registered: false; readonly refusal: RegistrationRefusal };
interface LanguageRegistry {
  register(unit: LanguageUnit): RegistrationOutcome;   // a refusal names the missing or inconsistent part
  units(): readonly LanguageUnit[];
}
interface ToolingRequest { readonly program: string; readonly args: readonly string[]; readonly timeoutMs: number }
interface ToolingResult { readonly exitCode: number | null; readonly stdout: string; readonly stderr: string; readonly timedOut: boolean }
interface ToolingSession { readonly workspace: string; run(request: ToolingRequest): Promise<ToolingResult> }
interface ToolingRefusal { readonly reason: 'permission-off' | 'setting-unreadable' | 'unavailable'; readonly detail: string }
interface ToolingSessionProvider { sessionFor(project: ClaimedProject): ToolingSession | ToolingRefusal }
interface SettingUnreadable { readonly unreadable: true; readonly detail: string }   // a per-repo setting that could not be read; never treated as empty or as a default
```

**Assumptions cited:** [[c3]] [[c5]]

### 5.2 sc2: Coverage vocabulary

**Owner Story:** `s1`
**Consumed by:** `s2`, `s3`, `s4`, `s5`, `s6`, `s8`

**Purpose:** The one set of states and reasons every review reports in, so audited, not-checked, unavailable, recognised-but-not-audited, not-recognised and refused-to-resolve mean the same thing for every language and every tool. s9 also consumes it (see the s9 boundary).

**Interface sketch (type-level):**

```
type CoverageState = 'audited' | 'recognised-not-audited' | 'not-recognised' | 'not-checked' | 'unavailable' | 'resolution-refused' | 'failed';
type NotCheckedReason = 'source-not-accessible' | 'git-url' | 'tarball-url' | 'undeclared-proxy' | 'source-undetermined';
interface CoverageEntry {
  readonly languageId: string | null;          // null when no unit claims the path
  readonly path: string;                       // repository-relative directory or manifest
  readonly subject: string;                    // project, ecosystem or coordinate the entry is about
  readonly state: CoverageState;
  readonly notCheckedReason?: NotCheckedReason;
  readonly detail: string;                     // what is missing or why; never empty for a non-audited state
}
type StopKind = 'unsupported-ecosystem' | 'graph-not-established' | 'resolution-refused' | 'unit-failed' | 'advisory-unavailable' | 'required-coverage-missing';
interface StopReason { readonly kind: StopKind; readonly subject: string; readonly path: string; readonly missing: string; readonly toResolve: string }
```

**Assumptions cited:** [[c5]] [[c7]]

### 5.3 sc3: Coordinate and provenance model

**Owner Story:** `s1`
**Consumed by:** `s2`, `s5`, `s8`

**Purpose:** How a resolved dependency is identified and where it came from, plus the version-scheme identifiers and the graph outcome a hook returns; the vocabulary the advisory client and the dispatcher both rely on to apply the private-package rules. s9 also consumes it (see the s9 boundary).

**Interface sketch (type-level):**

```
type SourceKind = 'public-registry' | 'declared-mirror' | 'other-registry' | 'git-url' | 'tarball-url' | 'local-path' | 'workspace' | 'undetermined';
type VersionSchemeId = 'semver' | 'pep440' | 'go-module' | 'maven' | 'nuget' | 'gem' | 'custom';
interface Coordinate { readonly ecosystem: string; readonly name: string; readonly version: string }
interface ResolvedDependency {
  readonly coordinate: Coordinate;
  readonly direct: boolean;
  readonly source: SourceKind;
  readonly registryHost?: string;
}
type VersionOrder = 'less' | 'equal' | 'greater' | 'uncomparable';
interface GraphOutcome {
  readonly established: boolean;                 // false = the graph could not be fully established
  readonly dependencies: readonly ResolvedDependency[];
  readonly reason?: string;                      // required when established is false
}
```

**Assumptions cited:** [[c7]]

### 5.4 sc4: Dispatch contract

**Owner Story:** `s2`
**Consumed by:** `s3`, `s4`, `s7`, `s8`

**Purpose:** How a repository is claimed and run: every unit that claims a path runs, no order or precedence decides anything, and a failed unit is reported against its language and never swallowed. s9 also consumes it (see the s9 boundary).

**Interface sketch (type-level):**

```
interface UnitRun {
  readonly languageId: string;
  readonly projects: readonly ClaimedProject[];      // ClaimedProject is defined in sc1
  readonly outcome: 'completed' | 'failed' | 'could-not-run';
  readonly entries: readonly CoverageEntry[];
  readonly dependencies: readonly ResolvedDependency[];
  readonly failure?: string;
}
interface DispatchResult {
  readonly units: readonly UnitRun[];            // sorted by languageId, never by registration order
  readonly unclaimed: readonly string[];        // paths no unit claimed
  readonly entries: readonly CoverageEntry[];    // merged
}
interface Dispatcher { dispatch(repoPath: string, targets: ReviewTargets): Promise<DispatchResult> }   // ReviewTargets is the existing review-targets type
```

**Assumptions cited:** [[c5]]

### 5.5 sc5: Coverage section shape

**Owner Story:** `s3`
**Consumed by:** `s4`, `s8`

**Purpose:** The single report section that lists every ecosystem and directory under exactly one heading, and says explicitly when everything was audited. s9 also consumes it (see the s9 boundary).

**Interface sketch (type-level):**

```
type CoverageHeading = 'audited' | 'recognised-not-audited' | 'not-recognised' | 'not-checked' | 'unavailable';
interface CoverageSection {
  readonly allAudited: boolean;               // true renders an explicit 'all audited' line
  readonly groups: readonly { readonly heading: CoverageHeading; readonly entries: readonly CoverageEntry[] }[];
}
interface CoverageReporter { build(result: DispatchResult): CoverageSection; render(section: CoverageSection): string }
```

**Assumptions cited:** [[c5]]

### 5.6 sc6: Required-coverage rule and stop decision

**Owner Story:** `s4`
**Consumed by:** `s8`

**Purpose:** What counts as required coverage, the per-repo setting that declares it for languages with no package ecosystem (default empty), and the evaluator that turns a ledger into either 'complete' or a named stop. It decides only: it is applied to a review by the audit runner (sc11, s9), not wired in by its owner. s9 also consumes it (see the s9 boundary).

**Interface sketch (type-level):**

```
interface RequiredCoverageSetting {
  readonly languages: readonly string[];        // language ids declared required; default []
  readonly paths: readonly string[];            // repository-relative path globs declared required; default []
}
type ReviewVerdictGate =
  | { readonly kind: 'complete'; readonly limits: readonly CoverageEntry[] }   // declared limits only, e.g. private packages
  | { readonly kind: 'stopped'; readonly stops: readonly StopReason[] };
interface StopEvaluator { evaluate(entries: readonly CoverageEntry[], setting: RequiredCoverageSetting): ReviewVerdictGate }   // entries are the merged ledger, so advisory outcomes added by the audit runner are evaluated too
interface RequiredCoverageSettingReader { read(repoPath: string): RequiredCoverageSetting | SettingUnreadable }   // SettingUnreadable is defined in sc1
```

**Assumptions cited:** [[c6]]

### 5.7 sc7: Advisory client contract

**Owner Story:** `s5`
**Consumed by:** `s8`

**Purpose:** The one path advisories are looked up through: it classifies every dependency by provenance, sends only public-registry coordinates, and reports every other outcome (matched, clean, not-checked, unavailable, unresolved version) in the shared vocabulary. s9 also consumes it (see the s9 boundary).

**Interface sketch (type-level):**

```
type AdvisoryOutcome =
  | { readonly kind: 'matched'; readonly advisoryId: string; readonly affectedRange: string; readonly severity: string }
  | { readonly kind: 'clean' }
  | { readonly kind: 'not-checked'; readonly reason: NotCheckedReason }
  | { readonly kind: 'unavailable'; readonly detail: string }
  | { readonly kind: 'unresolved-version'; readonly detail: string };
interface AdvisoryQuery { readonly coordinates: readonly Coordinate[] }       // public-registry coordinates only
interface MirrorDeclaration { readonly registryHost: string; readonly mirrorOf: 'public-registry' }   // from repo settings
interface AdvisoryClient {
  lookup(dependencies: readonly ResolvedDependency[], mirrors: readonly MirrorDeclaration[], versionOf: LanguageUnit): Promise<readonly { readonly dependency: ResolvedDependency; readonly outcome: AdvisoryOutcome }[]>;
}
```

**Assumptions cited:** [[c7]]

### 5.8 sc8: Resolution permission and isolated runner

**Owner Story:** `s6`
**Consumed by:** `s8`

**Purpose:** The per-repo permission (default off) and the isolated runner behind it: the only way a unit's tooling hook can run project code, with the checkout left unchanged.

**Interface sketch (type-level):**

```
interface ResolutionPermissionSetting { readonly allowProjectTooling: boolean }   // default false; per registered repository
interface PermissionGate extends ToolingSessionProvider {     // ToolingSessionProvider and SettingUnreadable are defined in sc1
  readonly setting: ResolutionPermissionSetting | SettingUnreadable;
}
interface IsolatedRunner {
  open(project: ClaimedProject): Promise<ToolingSession>;   // a private workspace; the checkout is read-only
  close(session: ToolingSession): Promise<{ readonly checkoutUnchanged: boolean }>;
}
```

**Assumptions cited:** [[c9]]

### 5.9 sc9: Repository contents query

**Owner Story:** `s7`
**Consumed by:** `s8`

**Purpose:** The one question the security review, the package tool, the build gate and the analyzer ask instead of keeping their own lists: which languages and projects does this repository contain, and what are their test conventions and commands.

**Interface sketch (type-level):**

```
interface RepositoryContents {
  readonly projects: readonly ClaimedProject[];
  readonly testFilePatterns: readonly { readonly languageId: string; readonly pattern: string }[];
  readonly commands: readonly { readonly languageId: string; readonly directory: string; readonly typecheck: readonly string[] | null; readonly test: readonly string[] | null; readonly resultFormat: 'tap' | 'exit-code' }[];
}
interface RepositoryContentsQuery {
  contentsOf(repoPath: string, scope: 'root-only' | 'whole-repository'): RepositoryContents;
}
interface LegacyPathMarker { readonly manager: 'npm' | 'pip' | 'cargo' | 'pipenv' | 'poetry'; readonly migrated: boolean }   // existing audits stay on their old path until migrated
```

**Assumptions cited:** [[c3]] [[c5]]

### 5.10 sc10: Shared acceptance suite harness

**Owner Story:** `s8`

**Purpose:** The one set of cases every language epic runs against its own fixtures to prove detection, review integration, direct and transitive auditing and stopping on a gap, with skipped cases reported as skipped. Its review-integration cases run through the audit runner (sc11).

**Interface sketch (type-level):**

```
interface AcceptanceFixture { readonly ecosystem: string; readonly repositoryRoot: string; readonly needsTool?: string }
interface AcceptanceCaseResult { readonly caseId: string; readonly status: 'passed' | 'failed' | 'skipped'; readonly detail: string }
interface AcceptanceReport {
  readonly languageId: string;
  readonly results: readonly AcceptanceCaseResult[];
  readonly declaredComplete: boolean;           // false when any case failed, or every case for an ecosystem was skipped
}
interface AcceptanceSuite { run(unit: LanguageUnit, fixtures: readonly AcceptanceFixture[]): Promise<AcceptanceReport> }
```

**Assumptions cited:** [[c5]]

### 5.11 sc11: Audit runner contract

**Owner Story:** `s9`

**Purpose:** The one assembly of a complete audit for the security review: it runs dispatch, looks up advisories for the resolved dependencies, records every outcome as a coverage entry, renders the coverage section, applies the stop evaluator and returns either a complete audit or a stop that carries no findings and no clean verdict. The existing npm, pip-family and cargo collector result is wrapped into coverage entries and otherwise unchanged. Owned by s9, the Story added by extending the Epic. The Define records no dependsOn for s9 and none from s8 to s9, and the framework checks consumers against that graph, so the consumer lists of sc1 to sc7 omit s9 and this contract's list omits s8; the true consumers are s9 (of sc1 to sc7) and s8 (of sc11), stated in the Story boundaries and the rollout.

**Interface sketch (type-level):**

```
interface AuditRequest {
  readonly repoPath: string;
  readonly targets: ReviewTargets;                       // the existing review-targets type
  readonly toolingProvider: ToolingSessionProvider;      // sc1; the default refuses everything, so an audit never runs project code unless a permission gate (sc8) is supplied
}
interface AdvisoryResult { readonly dependency: ResolvedDependency; readonly outcome: AdvisoryOutcome }   // AdvisoryOutcome is defined in sc7
interface LegacyAuditSummary {
  readonly entries: readonly CoverageEntry[];             // the existing collector's per-manager result as coverage entries; its findings are passed through unchanged
}
type AuditOutcome =
  | { readonly kind: 'complete'; readonly coverage: CoverageSection; readonly advisories: readonly AdvisoryResult[]; readonly legacy: LegacyAuditSummary; readonly limits: readonly CoverageEntry[] }
  | { readonly kind: 'stopped'; readonly coverage: CoverageSection; readonly stops: readonly StopReason[] };   // no findings and no clean verdict
interface AuditRunner { run(request: AuditRequest): Promise<AuditOutcome> }
```

**Assumptions cited:** [[c5]] [[c6]] [[c7]] [[c9]]

## 6. Story boundaries

### 6.1 Story STORY-5324e04f06fc2842-s1

**Owns:** `sc1`, `sc2`, `sc3`

The descriptor schema and its validator, the registry's storage and refusal messages, the schema-version rule, the default ToolingSessionProvider that refuses everything, the version-scheme table for the named schemes, and how a draft Gradle unit and a draft Go unit are used in tests to check the schema before it is frozen. The three contracts it owns are the shared vocabulary every later Story builds on.

### 6.2 Story STORY-5324e04f06fc2842-s2

**Owns:** `sc4`
**Depends on:** `sc1`, `sc2`, `sc3`

How the repository is walked (skip lists, symbolic links, bounds), how claims are collected and attributed, how a unit's failure is caught and turned into a UnitRun, and the deterministic sort that makes registration order irrelevant.

### 6.3 Story STORY-5324e04f06fc2842-s3

**Owns:** `sc5`
**Depends on:** `sc2`, `sc4`

Grouping rules that place each entry under exactly one heading, the wording of the headings and the explicit 'all audited' line, and the rendering used by the review report.

### 6.4 Story STORY-5324e04f06fc2842-s4

**Owns:** `sc6`
**Depends on:** `sc1`, `sc2`, `sc4`, `sc5`

The evaluation order for stops, the wording that names what is missing and what would resolve it, how declared limits are kept out of the stop path, how the required-coverage setting is stored, validated and read from the repository's own entry, and the refusal to treat an unreadable setting as empty. It is a pure evaluator over the merged entries: it does not call the dispatcher or the advisory client and is not wired into any review by this Story; the audit runner (s9) applies it.

### 6.5 Story STORY-5324e04f06fc2842-s5

**Owns:** `sc7`
**Depends on:** `sc1`, `sc2`, `sc3`

The advisory service choice and its request batching, the provenance-to-outcome mapping, the mirror declaration setting, the per-scheme matching of an installed version to an affected range, and the retry and timeout behaviour that decides when a lookup is 'unavailable'.

### 6.6 Story STORY-5324e04f06fc2842-s6

**Owns:** `sc8`
**Depends on:** `sc1`, `sc2`

The permission setting row and its default, the private workspace layout and the way the checkout is made read-only for the run, the environment given to a tooling run, the check that the checkout is unchanged afterwards, and the guidance text that tells the user how to enable permission.

### 6.7 Story STORY-5324e04f06fc2842-s7

**Owns:** `sc9`
**Depends on:** `sc1`, `sc4`

How each of the four tools is switched to read the contents query, the legacy markers that keep npm, pip-family and cargo on their present paths until migrated, and the tests that show the four tools agree for a language described once.

### 6.8 Story STORY-5324e04f06fc2842-s8

**Owns:** `sc10`
**Depends on:** `sc1`, `sc2`, `sc3`, `sc4`, `sc5`, `sc6`, `sc7`, `sc8`, `sc9`

The case list and its fixture layout, how a missing real tool turns a case into a skipped result, the rule that a language is not declared complete from skipped cases alone, and the report format language epics attach to their approvals. Its review-integration cases run through the audit runner (sc11), so s8 also depends on s9; the Define records no such edge, which this boundary states instead.

### 6.9 Story STORY-5324e04f06fc2842-s9

**Owns:** `sc11`

How one audit is assembled for the security review: the order of dispatch, advisory lookup, ledger update, coverage section and stop evaluation; how every advisory outcome (matched, clean, not checked, unavailable) becomes a coverage entry; how the existing npm, pip-family and cargo collector's result is wrapped into entries so those ecosystems are neither dropped nor reported as unrecognised; how a stop carries no findings and no clean verdict; and the wiring into the security review (the dependency evidence provider and the step handler), enforced from the first release with no flag. Depends on s2, s3, s4 and s5 (and through them on s1); the Define records no dependsOn for this Story, so the dependency is stated here and in the rollout. It consumes a ToolingSessionProvider (sc1) by injection, so it does not depend on s6; whether the production wiring should supply the permission gate (sc8) is a question for its LLD.

## 7. Non-functional targets

- **Performance:** Target (to be confirmed by measurement in the s2 and s5 LLDs and adjusted there if it does not hold): the repository is walked once per review, so cost grows with file count and not with registered languages times files; a walk of a 50,000-file repository completes within 10 seconds on a developer machine. Advisory lookups are batched at most 100 coordinates per request, run one at a time (the project forbids concurrent provider calls), and a lookup that has not answered within 60 seconds is reported as unavailable. Accuracy is preferred to speed throughout: a stop is never traded for a faster pass.
- **Security:** Only public-registry coordinates leave the machine, and a coordinate that is not provably public is not sent. Project code runs only through the isolated runner and only when the per-repo permission is on; the default is off and the lockfile-only path stays the default. The review never fetches git-URL or tarball sources. An unreadable settings file stops the review instead of falling back to a default. A stopped audit returns no findings and no clean verdict.
- **Observability:** Every outcome is a CoverageEntry with a state and a non-empty reason, every stop names what is missing and what would resolve it, and every unit run records whether it completed, failed or could not run, so a reader can tell what a review did without running it again.
- **Durability:** The descriptor carries a schema version from its first release, and a unit whose version the registry does not know is refused with the version named. Per-repo settings live in the repository's own entry in the daemon's repo-config file, written only by the daemon, so no client writes them directly.

## 8. Rollout

**Phase A — shared vocabulary and the language unit contract**

**Stories:** `s1`

s1 owns sc1, sc2 and sc3, which every other Story consumes, including the base types (claimed project, file view, tooling session, unreadable setting). Nothing else can be built or tested until a unit can be described, registered, validated and report in the shared vocabulary.

**Backward compat:** No existing behaviour changes. The registry starts empty and the default tooling provider refuses everything, so every existing review path runs exactly as today.

**Phase B — dispatch, advisory lookup and the tooling gate**

**Stories:** `s2`, `s5`, `s6`

s2, s5 and s6 each depend only on s1 and do not depend on one another, so they can be built in any order or in parallel: the dispatcher (sc4), the advisory client (sc7) and the permission gate with the isolated runner (sc8).

**Backward compat:** The dispatcher runs over an empty or test-only registry, so existing reviews are unaffected. The advisory client and the tooling gate are not yet called by the existing npm, pip-family and cargo audit path (k6).

**Phase C — coverage reporting and one answer to 'what does this repository contain'**

**Stories:** `s3`, `s7`

s3 needs the dispatcher result (s2) to build the coverage section, and s7 needs the unit contract (s1) and the dispatcher (s2) to switch the four tools to the contents query. They do not depend on each other.

**Backward compat:** s7 keeps npm, pip, pipenv, poetry and cargo on their present paths through the legacy markers until a language epic migrates them (k6, ac23). The coverage section is added to the report without removing existing report fields.

**Phase D — the stop evaluator and required coverage**

**Stories:** `s4`

s4 evaluates the merged ledger against the required-coverage setting and owns that setting. It lands after reporting exists (s3) so every stop can name exactly what is missing. It only decides: nothing in a review calls it until s9 lands.

**Backward compat:** No review changes in this phase. The evaluator and the setting are added and tested on their own, so no user-visible behaviour changes until Phase E.

**Phase E — one complete audit for the security review, enforced from the first release**

**Stories:** `s9`

s9 depends on s2 (dispatch), s3 (coverage section), s4 (stop evaluator) and s5 (advisory client), and through them on s1; the Define records no dependsOn for it, so this phase states the dependency. It owns sc11, the one assembly that runs dispatch, looks up advisories, records every outcome as a coverage entry, applies the evaluator and is called by the security review. It lands after s3, s4 and s5 and before s8.

**Backward compat:** This is the first phase that changes what a user sees, and only for the security review, the one review that is live (design and code review are disabled and are being rewritten). The security review runs only when a user or agent calls it, so no gate depends on it. Enforced from this release with no flag: an on-demand security review of a repository with an ecosystem no unit recognises, or with a graph that cannot be established, returns a stop that names what is missing instead of findings. The existing npm, pip-family and cargo collector keeps running and its result is wrapped into coverage entries, so those repositories behave as they do today (k6). See the first risky bit for the order of the language epics.

**Phase F — the shared acceptance suite**

**Stories:** `s8`

s8 consumes every other contract including sc11, so it lands last (it also depends on s9, an edge the Define does not record) and is what each language epic then runs against its own fixtures.

**Backward compat:** No existing behaviour changes; the suite only adds cases and fixtures.

**Ordering rationale:** The order follows the Epic's dependsOn edges and contract ownership, plus one edge the Define does not record. s1 owns sc1 to sc3 and goes first. s2, s5 and s6 depend only on s1, so they share Phase B. s3 (owner of sc5, needs sc4 from s2) and s7 (needs sc1 and sc4) share Phase C. s4 (owner of sc6, needs sc5 from s3) is Phase D. s9 (owner of sc11) consumes sc4 from s2, sc5 from s3, sc6 from s4 and sc7 from s5, so it follows s4 and is Phase E. s8 needs every other contract including sc11 and is Phase F. Every owner lands in an earlier phase than each of its consumers. The Define's own edges leave s9 without dependencies and s8 without an edge to s9; the HLD states both in section 6 and here instead.

**Risky bits**

| Area | Why | Mitigation |
| :--- | :--- | :--- |
| A stop on insrc's own repositories once the audit runner ships (s9, decided: enforce from the first release) | pnpm, yarn and Go projects are recognised but not audited today and the review still completes, and a repository with Maven, Gradle, sbt, NuGet, Bundler or Composer passes with no note. Once s9 ships, an on-demand security review of such a repository returns a stop. For insrc itself the unrecognised project is the jetbrains-plugin Gradle build, which only the JVM language epic recognises; the TS/JS and Go epics do not unblock it. Until that epic lands the security review of insrc returns a stop and human approval is the only check on it. | Order the language epics so the JVM epic (Java, Kotlin, Scala, which includes Gradle) lands first or alongside the TS/JS (pnpm, yarn) and Go epics, and say in the s9 release note which ecosystems stop the review. The foundation does not decide that order; it is recorded here so the program plan and each language epic's triage take it into account. |
| Existing npm, pip-family and cargo projects reported as unrecognised by the audit runner (s9) | Those ecosystems are not registered as units until their own language epics, so the dispatcher claims nothing for them; an audit runner that read only the dispatcher result would report them as not recognised and stop every repository that has a package.json, breaking k6 and acceptance criterion ac5. | The audit runner wraps the existing collector's per-manager result into coverage entries (audited for the managers it audits, recognised-not-audited for the ones it skips) and merges them into the ledger before the stop evaluator runs. s9's LLD must include a characterization test that pins the present output for npm, pip-family and cargo before the wiring is switched. |
| Descriptor schema too narrow for a later language (s1) | The descriptor fields are chosen before any language epic exists. Kotlin and Ruby are not in the indexer's extension map, Gradle projects may have no lockfile, and the build gate reads the repository root only while the security review walks the whole repository, so a field that fits TypeScript and Go may not fit a Gradle multi-module build. | Carry a schemaVersion from the first release with a refusal that names an unknown version, and require s1's tests to register a draft Gradle unit and a draft Go unit against the schema before it is frozen, so a missing field is found before the first language epic. |
| Behaviour drift when the four tools switch to the contents query (s7) | The package tool picks the first lockfile that exists, the security review records two managers of one family as an ambiguity, and the build gate treats a root with markers of two types as unknown; a shared description must not change any of these results for npm, pip-family and cargo (k6). | Before switching a tool, add characterization tests that pin its present output for those three ecosystems, keep the legacy markers until a language epic migrates them, and run the same tests after the switch. |
| Dependency edges for s9 and s8 are stated in the HLD, not in the Define | The extend path that added s9 cannot record dependsOn or the operationalizes links, and the user chose not to edit the approved Define by hand. A tool that reads only the Define will not see that s9 follows s2, s3, s4 and s5, or that s8 follows s9, and s9 also does not depend on s6 although the production audit may need the permission gate. The framework also validates contract consumers against the Define's graph, so the machine-readable consumer lists of sc1 to sc7 omit s9 and the list of sc11 omits s8. | Read the HLD's section 6 and section 8 for the order. The s9 LLD decides whether the production wiring supplies the permission gate (sc8) by injection or whether s9 should also depend on s6, and says so; any plan or build for s9 and s8 follows this HLD's order. |

## 9. Alternatives considered

### 9.1 a1: Declarative language descriptors with one generic engine

Each language is a data record; a single engine does detection, dispatch, resolution and reporting for every record.

Every language is described by a plain data record naming the manifests and lockfiles it claims, the directories it skips, its version-comparison scheme by name, its test-file patterns and its typecheck and test commands. One generic engine reads all records, claims paths for every record that matches (no precedence), establishes dependency graphs by one of a small closed set of named strategies (read a lockfile, run the ecosystem's tool in isolation), and writes the coverage ledger. The four existing places (security-review manifest tables, the package tool's Manager union, the build gate's project markers, the analyzer's test patterns) become readers of the same records.

Adding a language is a data edit: write a record, add fixtures, run the shared suite. Registration validation is a schema check over the record, so a missing part is named exactly. The cost is expressiveness: ecosystems whose graph can only be established by running their own build tool (Gradle, Maven, sbt, MSBuild) need behaviour that a closed set of named strategies cannot express, so each such language would force a new strategy into the engine, which makes the engine the place every language epic edits.

**Pros:**
- One place to read and one schema to validate, so a missing part is refused with a named field.
- The four hard-coded lists collapse into one set of records, with no per-language code to review for the simple lockfile ecosystems (pnpm, yarn, Go).
- Detection and claiming are pure functions of the record and the file list, so two languages claiming one directory is testable without any tool installed.

**Cons:**
- Resolution through the ecosystem's own tooling (Gradle, Maven, sbt, NuGet, Bundler) cannot be expressed as data, so the closed strategy set must grow with each language epic and the engine becomes a shared edit point.
- Version comparison for ecosystems with their own ordering rules (Maven qualifiers, NuGet, Ruby gems) needs code, so a name-referenced scheme table still sits inside the engine.
- A record cannot carry the per-ecosystem failure reasons that a stop must name without the engine learning each ecosystem's failure shapes.

**Cost estimate:** M

**Rejected because:** Fits the 'describe once' goal best on paper, but data alone cannot establish a graph through an ecosystem's own build tool or carry per-ecosystem version rules and failure reasons, so k4 and k7 are only partly met and the engine becomes the shared edit point every language epic touches.

### 9.2 a2: Language handlers behind a delegate contract

Each language is a code handler implementing one contract; a dispatcher runs every handler that claims part of a repository and merges the results.

The framework defines a handler contract: claim paths in a repository, resolve a project's direct and transitive dependencies (from files or through the ecosystem's tooling), compare versions, report test-file naming and typecheck and test commands, and name its coverage state. A registry holds handlers; a dispatcher asks every handler to claim paths, runs every handler that claims something, and merges their outputs into one coverage ledger. This is the delegate model, and insrc itself, which mixes TypeScript and Kotlin, is the first mixed-language fixture.

Every language is code, so any ecosystem can be handled and per-ecosystem failure reasons come from the handler that knows them. The cost is that the one description the Define asks for is spread across methods, so the build gate and the analyzer must call into handlers for facts that are really data (a test-file pattern, a default command), and registration validation can check only that the methods exist, not that they are complete or consistent.

**Pros:**
- Any ecosystem can be supported, including ones that need their own build tool to establish a graph, because behaviour is code and not a closed list of strategies.
- Each handler produces the exact failure reason for its own ecosystem, with no shared engine learning every failure shape.
- Matches the stated delegate model and keeps a language's behaviour in one module that its own epic owns.

**Cons:**
- Facts that are really data (manifest names, test patterns, default commands) are buried in methods, so the build gate and the analyzer need a handler call for a lookup that is a table today.
- Registration can verify that methods exist but not that a handler is complete, so the named-missing-part message is weaker than a schema check.
- Handlers can drift in how they report coverage unless a shared reporting layer forces one shape, so that layer is extra work inside the foundation.

**Cost estimate:** L

**Rejected because:** Handles every ecosystem and keeps failure reasons with the code that knows them, but facts that are plainly data live behind method calls, so k11 is only partly met and registration cannot check completeness as strictly.

### 9.3 a3: Descriptor plus behaviour hooks behind one registered contract — **CHOSEN**

A language is a data descriptor for what is declarative plus typed hooks for what is not, registered and validated as one unit; core owns dispatch, the coverage ledger and the stop rule, and a final assembly Story joins them for the security review.

A language registers one unit with two parts. The descriptor part is data: the manifests and lockfiles it claims, directories it skips, how test files are named, default typecheck and test commands, the version scheme it uses and whether its graph is read from files or needs tooling, per project type. The hook part is code: how to read a graph from files, how to run the ecosystem's tooling in isolation when permitted, and how to compare versions when the named scheme is not enough. Core owns everything shared: a dispatcher that runs every unit that claims part of a repository with no precedence, a coverage ledger, the stop rule evaluator, the advisory client with its public-only filter, the per-repo permission and required-coverage settings, and the shared acceptance suite harness.

The four existing places read the descriptor part, so the data the build gate and the analyzer need stays data. The hook part carries what data cannot, and per-ecosystem failure reasons come from hooks. Registration validation checks the descriptor against a schema, names the exact missing part, and refuses a unit whose descriptor says 'needs tooling' but supplies no tooling hook. One Story assembles the pieces for the security review: it runs dispatch, looks up advisories for the resolved dependencies, records every outcome as a coverage entry and applies the stop evaluator, so no language epic builds that assembly. The cost is two surfaces to learn and a contract with more parts than either alternative alone.

**Pros:**
- Data stays data: the build gate, the package tool and the analyzer read descriptor fields directly, without calling into language code.
- Registration is checked twice, by a schema check on the descriptor and a consistency check between descriptor and hooks, so the named missing part is exact.
- Behaviour that must be code (Gradle, Maven, sbt, NuGet, Bundler resolution, per-ecosystem version rules, failure reasons) lives in the language's own hooks, so no language epic edits the shared core.
- Core owns the coverage ledger, the stop rule, the settings, the advisory client and the one assembly into the security review once, so every language reports in one shape.

**Cons:**
- Two surfaces, descriptor and hooks, so a maintainer must learn both, and the contract between them (which hook a descriptor field requires) is itself something to specify and test.
- A larger foundation than a1: it builds the schema, the hook contract, the validator, the core and the assembly together before the first language epic can start.
- Descriptor fields chosen now may be too narrow for a later language, so the schema needs a version and a migration rule from the first release.

**Cost estimate:** L

### 9.4 a4: One external multi-ecosystem scanner behind a thin adapter

Delegate dependency detection and advisory matching for all ecosystems to a single external scanner binary and adapt its output.

Instead of writing per-language dependency logic, the foundation drives one external scanner that already understands many ecosystems' lockfiles and writes its findings into the coverage ledger through a thin adapter. Language knowledge needed elsewhere (test-file names, typecheck and test commands) stays in a small shared table used by the build gate and the analyzer. The scanner replaces most of what each language epic would build for dependency auditing.

This is the smallest path to many ecosystems, but it moves the hard constraints onto a tool the project does not control. The scanner must be installed and its output readable, which the project has already found is not true of pnpm, yarn and Go audit output; the public-only filter and the not-checked states for private, git-URL and tarball dependencies must be enforced on a tool's own queries; and ecosystems that need their own build tool to establish a graph are handled however the scanner handles them. The no-execution rule from the shipped security-review fix means the scanner must be run with the same checked-program and isolated-workspace rules, which constrains which scanners qualify.

**Pros:**
- Widest ecosystem reach for the least new parsing code, because one tool reads many lockfile formats.
- No per-language dependency logic for the lockfile ecosystems, so the language epics shrink to fixtures and reporting.
- A single advisory path means one place to enforce the public-only filter, if the tool allows it.

**Cons:**
- Whether a given scanner sends only public-registry coordinates, never queries by a private package name, and can be run without executing repository code has not been established, so k3, k4 and k10 depend on a tool whose behaviour is not ours to change.
- It does not remove the four hard-coded lists: the build gate, the package tool and the analyzer still need a shared language description, so s1 and s7 are not delivered by it.
- Every environment must have the scanner installed and its output must be readable, and when it is absent or unreadable the review would have to stop, which the existing audit output problem for pnpm, yarn and Go shows is a real failure mode.

**Cost estimate:** M

**Rejected because:** Cheapest on paper but depends on an unverified tool for the constraints that matter most (k3, k4, k9, k10), and it does not deliver the shared description at all (k11, s1, s7).

## 10. References

- **[[c1]]** `code` `src/workflow/security-review/dependency-advisories.ts:57-76` — "const MANIFEST_FILES: ReadonlyArray<readonly [string, Manager]> = ["
- **[[c2]]** `code` `src/daemon/tools/builtins/pkg/index.ts:41-44` — "export type Manager ="
- **[[c3]]** `code` `src/daemon/steps/build-step/validation-checks.ts:52` — "export type ProjectType = 'node' | 'python' | 'go' | 'rust' | 'jvm' | 'unknown';"
- **[[c4]]** `code` `src/analyze/explore/test-locate.ts:47-48` — "const TEST_STEM_RX = /^(test_|spec_)|(_test|_spec)$/i;"
- **[[c5]]** `code` `src/workflow/review-round/evidence-provider.ts:24` — "export type EvidenceProviderCategory = 'secret-scan' | 'sast' | 'dependency-sbom' | 'iac-container' | 'language-native';"
- **[[c6]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts` — "const MANAGER_MODE: Record<Manager, PerManagerMode> = {"
- **[[c7]]** `code` `src/daemon/steps/build-step/command-setting.ts` — "export class BuildSettingUnreadable extends Error {"
- **[[c8]]** `code` `src/indexer/resolver.ts:365-368` — "return EXT_TO_LANG[ext] ?? 'config';"
- **[[c9]]** `code` `src/workflow/security-review/dependency-sbom-evidence-provider.ts` — "export function createDependencySbomEvidenceProvider(repoPath: string): EvidenceProvider {"
- **[[c10]]** `code` `src/workflow/security-review/run-security-review.ts:205` — "export function runSecurityReview("
- **[[c11]]** `code` `src/workflow/security-review/handle-security-review-step.ts`
- **[[c12]]** `doc` `docs/epics/shared-language-coverage-foundation-reviews-E202612025324e04f/S009/EXT.md`

## 11. Open questions

- Item f2: architectureShape carries no inline bundle references; s1 holds direct-read bundles only because the analyzer was not run for this redo, and the registry, dispatcher, ledger, stop evaluator, advisory client, tooling gate and audit runner are new components with no existing module to cite. Re-check against the code at the s9 LLD with module-scoped analyzer runs over src/workflow/security-review.
- Item sc2: s9's consumption of sc1 to sc7 and s8's consumption of sc11 do not follow from the Define's dependsOn edges, because the Define records no dependsOn for s9 and none from s8 to s9; the framework refuses such consumers, so the machine-readable consumer lists omit s9 and s8 and the HLD states the true edges in the s8 and s9 boundaries and in the rollout. Decide at the s9 LLD whether s9 should also depend on s6 (it receives a ToolingSessionProvider by injection) and whether the Define should later be revised to record the edges.

## Citations

- **[[c1]]** `code` `src/workflow/security-review/dependency-advisories.ts:57-76` — "const MANIFEST_FILES: ReadonlyArray<readonly [string, Manager]> = ["
- **[[c2]]** `code` `src/daemon/tools/builtins/pkg/index.ts:41-44` — "export type Manager ="
- **[[c3]]** `code` `src/daemon/steps/build-step/validation-checks.ts:52` — "export type ProjectType = 'node' | 'python' | 'go' | 'rust' | 'jvm' | 'unknown';"
- **[[c4]]** `code` `src/analyze/explore/test-locate.ts:47-48` — "const TEST_STEM_RX = /^(test_|spec_)|(_test|_spec)$/i;"
- **[[c5]]** `code` `src/workflow/review-round/evidence-provider.ts:24` — "export type EvidenceProviderCategory = 'secret-scan' | 'sast' | 'dependency-sbom' | 'iac-container' | 'language-native';"
- **[[c6]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts` — "const MANAGER_MODE: Record<Manager, PerManagerMode> = {"
- **[[c7]]** `code` `src/daemon/steps/build-step/command-setting.ts` — "export class BuildSettingUnreadable extends Error {"
- **[[c8]]** `code` `src/indexer/resolver.ts:365-368` — "return EXT_TO_LANG[ext] ?? 'config';"
- **[[c9]]** `code` `src/workflow/security-review/dependency-sbom-evidence-provider.ts` — "export function createDependencySbomEvidenceProvider(repoPath: string): EvidenceProvider {"
- **[[c10]]** `code` `src/workflow/security-review/run-security-review.ts:205` — "export function runSecurityReview("
- **[[c11]]** `code` `src/workflow/security-review/handle-security-review-step.ts`
- **[[c12]]** `doc` `docs/epics/shared-language-coverage-foundation-reviews-E202612025324e04f/S009/EXT.md`
