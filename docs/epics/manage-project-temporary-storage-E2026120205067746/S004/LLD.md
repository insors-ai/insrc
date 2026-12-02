<!-- insrc:artifact LLD-05067746c91deddd-s4 -->

# LLD: STORY-05067746c91deddd-s4 — Adopt managed temp across controlled producers

## Summary

**Epic:** `manage-project-temporary-storage`
**HLD base run:** `wf-1796198484268-9se1w3`
**HLD effective hash:** `cc012f3d99a2...`
**Tracker:** [insors-ai/insrc#463](https://github.com/insors-ai/insrc/issues/463)

Route producer work by explicit request checkout or the stable authority-issued daemon scope. A daemonless coordinator uses the same authority binding or a deliberate isolated fixture authority. Preserve request provenance across async and worker launches. Set one child's environment and tool-specific options after a durable reservation and pre-exec bind. Keep credentials and global process environment intact. Read the base from the bound authority instead of inheriting child temp as a new base.

For native VS Code, hold the mixed profile while the owned process group can write. Enumerate required JSON, retainedRoot-relative files, qualification logs and published references. Copy retained files into an independently registered evidence bundle, preserve relative paths consumed by reports, verify contents and publish the stable evidence reference manifest with an atomic current-generation switch. For new runs retainedRoot points to a compatibility-shaped evidence bundle. Existing unmanaged references remain at their published paths. When publication or external export fails, retain protected source and a durable handoff intent. Resume idempotently after drain, copy, verify, publish or release interruptions. After publication, verify using the report reader and then release scratch, while the separate cache allocation or independently detached cache can age. Published durable evidence needs no long-lived temp pin. Holds are explicit when a future consumer still requires the managed copy.

Use the producer inventory and checking rules below. Qualify real writes in every covered family, including native Electron profile caches and the test coordinator's tsx cache. Assert before/after linked evidence and unmanaged sentinels, and correlate the new sc3 attempt with filesystem outcomes.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Diagrams](#5-diagrams)
6. [Interaction with shared contracts](#6-interaction-with-shared-contracts)
7. [Error paths](#7-error-paths)
8. [Test strategy](#8-test-strategy)
9. [Alternatives considered](#9-alternatives-considered)
10. [References](#10-references)

## 1. Epic impact analysis

**Does not apply**: No earlier Story has an approved BUILD.

## 2. HLD context

> See **HLD-05067746c91deddd** § 2. Framework summary

**Rollout phase:** Phase C — producer cutover
**Consumes:** `sc1` (Managed temp scope and base), `sc2` (Temp ownership and deletion authority), `sc3` (Temp cleanup observation), `sc4` (Published managed-temp guidance)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Own authoritative base provenance, project and daemon scope, per-user metadata placement, launch reservation and borrower state, process observation, pin lifecycle, claim fencing and recovery, and the MCP/local contracts. Define the supported proof boundary and fail closed when it cannot be established. — owns `sc1`, `sc2`
- `s2`: Own supervised cadence, configured class retention, strict 85% mode selection, aged-unregistered progress, contained platform removal, volume telemetry and local pressure delivery. Reclaim only from a recognized scope using a valid claim and tested platform primitives. — owns `sc3`
- `s3`: Own the canonical agent instructions and prove propagation across daemon refresh and packaged hosts. Gate managed requirements against live admitted operations and document compatibility outcomes. — owns `sc4`

## 3. Contract details

**Surface level:** internal

### 3.1 `ProjectTempResolver.resolve`

```typescript
resolve(fullProjectPath: string): Promise<ProjectTempLocation>
```

**Parameters:**
- `fullProjectPath: string` — Canonicalizable project path obtained from the operation rather than process-global state.

**Returns:** `Promise<ProjectTempLocation>` — Common path and hash used by the producer.

**Errors:**
- `Scope unavailable` when A project-bound operation lacks canonicalizable project context.

**Preconditions:**
- The producer declares project or daemon ownership explicitly.

**Postconditions:**
- A project-bound operation cannot use another project or generic fallback.

### 3.2 `TempOwnership.allocate`

```typescript
allocate(scope: ManagedTempScope, retentionClass: TempClass, owner: TempOwner): Promise<TempLease>
```

**Parameters:**
- `scope: ManagedTempScope` — Authority-issued project or internal daemon scope.
- `retentionClass: TempClass` — Purpose selected by the producer.
- `owner: TempOwner` — Owner whose process identity and lifecycle cover the child or owned run.

**Returns:** `Promise<TempLease>` — Allocation and renewable protection consumed by the producer.

**Errors:**
- `Ownership unavailable` when The authority cannot establish a durable allocation for the scope.

**Preconditions:**
- Allocate before work writes or a child starts.

**Postconditions:**
- Protect the child with pre-exec reservation and borrower binding. Release only after verified quiescence and committed evidence publication or hold.

## 4. Data model changes

### 4.1 `Controlled producer ownership` — invariant-change

Each producer invocation owns one explicit scope and zero or more independently classified managed allocations. For native qualification, a durable handoff record links one run to its draining profile, optional separate cache, staged evidence bundle and one published evidence generation. The source is not eligible during copying or an uncertain publication. Reconcile by reading the durable current manifest before retry. A published generation points only to verified evidence, and source release can be retried idempotently.

**Call sites:**
- `src/agent/providers/cli-provider.ts`
- `src/daemon/steps/build-step/validation-checks.ts`
- `src/daemon/source-release-qualification.ts`
- `scripts/test-harness/run.mjs`
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-native-runner.ts`

### 4.2 `Provider and direct agent launch` — invariant-change

Project context for agent turns; daemon scope for provider probes. Schema and turn-local exports are scratch; explicitly retained diagnostics are evidence. The process-group adapter binds the child and drains it before release. Test CLI provider, shared Vibe and direct IDE Vibe launch with distinct concurrent checkouts.

**Call sites:**
- `src/agent/providers/cli-provider.ts`
- `src/shared/vibe-adapter.ts`
- `vscode-plugin/src/chat/cli-adapter.ts`
- `src/daemon/model-check.ts`

### 4.3 `Daemon validation, analyze and tests` — invariant-change

Use the resolved operation checkout or declared daemon scope for projectless health checks. Validation TAP and analyzer diagnostics classify as evidence only when retained, with an explicit export. Pytest JUnit and Go coverage are scratch unless referenced by a report. Keep record readers working after release. Test blocked validation, cancellation and report lookup.

**Call sites:**
- `src/daemon/steps/build-step/validation-checks.ts`
- `src/analyze/context/driver.ts`
- `src/daemon/tools/builtins/test/index.ts`

### 4.4 `Tool and workflow scratch` — invariant-change

Use the invoking checkout for Git, Kubernetes, cloud-tool payloads and workflow handoff. Allocate scratch, keep secret material private and preserve earlier immediate deletion after verified drain. Release after result ingestion or atomic export. Test per-family override and cancellation with local stand-ins.

**Call sites:**
- `src/daemon/tools/builtins/git/op-table.ts`
- `src/daemon/tools/builtins/k8s/index.ts`
- `src/daemon/tools/builtins/cloud/aws/cloudformation.ts`
- `src/daemon/tools/builtins/cloud/aws/lambda.ts`
- `src/daemon/tools/builtins/cloud/gcp/functions.ts`
- `src/daemon/tools/builtins/cloud/gcp/secrets.ts`
- `src/workflow/team/handoff.ts`

### 4.5 `Native test and tsx cache` — invariant-change

Use the coordinator checkout or explicit isolated authority. Classify per-run code/profile workspace as scratch, regenerable native and tsx caches as cache, and selected result/log paths as evidence. Verify effective paths independently of TMPDIR, including existing tool-specific overrides. Keep process-group shutdown and report handoff before release. Exercise a real native run and a controlled tsx child.

**Call sites:**
- `scripts/test-harness/run.mjs`
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-native-runner.ts`
- `vscode-plugin/src/panels/__tests__/scratch-dated-t10-native.test.ts`

### 4.6 `Daemon lifecycle and maintenance utilities` — invariant-change

Use the verified source checkout for checkouts that actually carry project context and the stable daemon scope for projectless work. Source qualification scratch and connection probe output use managed allocation. Keep trust, transaction-local adjacent rename targets and managed release staging in their existing dedicated owner locations where atomicity or trust requires it. Preserve each producer's transaction cleanup and test rollback and busy paths.

**Call sites:**
- `src/daemon/source-release-qualification.ts`
- `src/cli/services/connection-maintenance.ts`
- `src/shared/source-actor-client.ts`
- `src/daemon/managed-release-staging.ts`
- `src/daemon/legacy-cutover-admission.ts`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)
- [Component dependencies](./component-dependency.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc1` | consumes | Resolve checkout or the private stable daemon scope with the common binding, and propagate authoritative provenance to nested children. |
| `sc2` | consumes | Reserve durably before spawn, bind before exec, drain all borrowers, then publish evidence or pin and release. Ordinary evidence retains its class deadline. |
| `sc3` | consumes | Join a new sweep ID to filesystem identity, fixture scope coverage and test timestamps. Verify physical outcomes separately from volume metrics. An old or blocked attempt cannot pass qualification. |
| `sc4` | consumes | Use the canonical ordered action and readiness oracle to test packaged and runtime launch behavior together. |

## 7. Error paths

**Error cases**

- **Producer lacks attributable checkout** (recoverable)
  - Detection: Request has missing or ambiguous project provenance
  - Response: Fail project-bound work before creating output. Route explicitly projectless work via the daemon-owned scope authority.
  - User impact: Actionable scope error without mixing projects.
- **Allocating, renewing or pinning fails** (recoverable)
  - Detection: Authority returns a durable-state or ownership error
  - Response: Avoid launching with unprotected storage. Signal and drain an already running owned child if its protection cannot be ensured. Preserve lease/evidence state for recovery or retry.
  - User impact: No silent loss of retained evidence.
- **Child interrupted or output export fails** (recoverable)
  - Detection: Timeout, abnormal child exit, or evidence verification failure
  - Response: Drain the owned process group. Leave recoverable evidence in its independently protected path until verified export or pin.
  - User impact: Evidence remains available for retry.
- **Live profile contains both caches and evidence** (recoverable)
  - Detection: Fixture detects mixed layout
  - Response: Keep ancestor protected while the runtime is live. Separate evidence and remaining cache after shutdown before marking the cache eligible.
  - User impact: Retention is independent after the run.
- **Gate cannot bind the borrower** (recoverable)
  - Detection: Launch identity or the authority's durable bind fails
  - Response: Close the pre-exec gate and reconcile or preserve the reservation before retry.
  - User impact: No unprotected real child writes.
- **Crash during evidence publication** (recoverable)
  - Detection: Handoff intent exists but current manifest and staged evidence are in different generations
  - Response: Reconcile current valid manifest and verify protected source before continuing. Keep scratch fenced until the stable evidence reference can be opened.
  - User impact: No published native link points at reclaimable source bytes.
- **Sweep evidence is stale** (recoverable)
  - Detection: Attempt ID, backing filesystem, time or covered scope fails the fixture correlation
  - Response: Fail qualification and keep test output available for diagnosis.
  - User impact: A different project's cleanup cannot satisfy this fixture.
- **Controlled producer lacks project provenance** (recoverable)
  - Detection: Request scope missing or ambiguous
  - Response: Fail before writing for project-bound operations. Use daemon scope only for declared projectless work.
  - User impact: Prevents cross-project attribution.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Nested child sees TMPDIR already managed | Reuse explicit base/scope provenance from parent protocol. Do not derive a second managed tree from child TMPDIR. |
| Repository lacks a running daemon | Use Story 1 local authority where supported with the same path and registry; fail early where broker access is required. |
| Published evidence, socket/atomic rename staging or release-trust directories | Honor existing dedicated destinations and same-filesystem requirements. Inventory separately and expose the ownership reason for any required fixed location. |
| Current run publishes retainedRoot and cleanup removes cache | Use the same report reader after cleanup and verify the published paths resolve. |
| Legacy path outside managed storage | Never admit it to a managed sweep. |
| Tool ignores TMPDIR | Qualify its supported override or document a fixed owner exception with reason. |

## 8. Test strategy

**Test framework:** `Repository test coordinator and Node test runner, with deterministic fixtures and injected clock or filesystem probes where necessary.`

**Test levels**

- **contract** — Prove every controlled temp producer is attributed and classified
  - Subjects: `Producer inventory coverage`, `Concurrent project and daemon-scope routing`, `Child scoped environment and ownership`
  - Fixtures: `Spawn recorder, two checkouts, fixture with no daemon, supported process ownership probes`
- **integration** — Native cache/evidence and filesystem pressure
  - Subjects: `Native VS Code cache and evidence`, `Legacy unmanaged sentinel`, `Both cleanup modes and persistent pressure`
  - Fixtures: `One isolated backing-scope fixture, seed legacy data outside managed roots, injected samples for threshold, local notification sink`
- **smoke** — Verify packaged and local entrypoints use the same root
  - Subjects: `Packaged host guidance/producer parity`, `Evidence export and blocked launch recovery`
  - Fixtures: `Supported host bundles and test coordinator`
- **integration** — Exercise reviewed cross-story failure boundaries
  - Subjects: `Two real scope contexts and daemonless harness with nested children and verified effective temp and cache writes.`, `Source scan plus producer matrix against wrappers, fixed-location exclusions, and tsx cache behavior.`, `Real native report reader before and after eligible cache cleanup, protected live group, and handoff failure at each publication boundary.`, `Fresh sweep ID and scope coverage plus targeted on-disk evidence and cache assertions.`, `Historical unmanaged sentinel and old published path remain accessible after both modes.`
  - Fixtures: `Isolated authority and payload filesystem probes, with interrupted-process and mixed-version test doubles where applicable.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Producer inventory coverage`, `Concurrent project and daemon-scope routing`, `Child scoped environment and ownership`, `Packaged host guidance/producer parity`, `Two real scope contexts and daemonless harness with nested children and verified effective temp and cache writes.`, `Source scan plus producer matrix against wrappers, fixed-location exclusions, and tsx cache behavior.` |
| `ac2` | `Native VS Code cache and evidence`, `Both cleanup modes and persistent pressure`, `Evidence export and blocked launch recovery`, `Real native report reader before and after eligible cache cleanup, protected live group, and handoff failure at each publication boundary.`, `Fresh sweep ID and scope coverage plus targeted on-disk evidence and cache assertions.` |
| `ac3` | `Legacy unmanaged sentinel`, `Historical unmanaged sentinel and old published path remain accessible after both modes.` |

## 9. Alternatives considered

### 9.1 a1: Per operation ownership — **CHOSEN**

Lease work at each producer boundary.

Route scoped allocations per operation, using the shared launch protocol and a transactional handoff for retained evidence.

### 9.2 a2: Global temp override

Set temp variables once for the daemon.

Point the process-wide environment at a single temp directory inherited by producers by default.

**Rejected because:** A global override conflates project context, producer ownership and lifetime classes.

## 10. References

- **[[c1]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/HLD.md`
- **[[c2]]** `doc` `/tmp/.insrc/cross-story-design-review-05067746c91deddd.md`
- **[[c3]]** `step-output` `s4`
- **[[c4]]** `step-output` `s5`
- **[[c5]]** `step-output` `s6`
- **[[c6]]** `code` `src/agent/providers/cli-provider.ts`
- **[[c7]]** `code` `src/daemon/steps/build-step/validation-checks.ts`
- **[[c8]]** `code` `src/daemon/source-release-qualification.ts`
- **[[c9]]** `code` `scripts/test-harness/run.mjs`
- **[[c10]]** `code` `vscode-plugin/src/panels/__tests__/fixtures/scratch-native-runner.ts`
- **[[c11]]** `code` `src/shared/vibe-adapter.ts`
- **[[c12]]** `code` `vscode-plugin/src/chat/cli-adapter.ts`
- **[[c13]]** `code` `src/daemon/model-check.ts`
- **[[c14]]** `code` `src/analyze/context/driver.ts`
- **[[c15]]** `code` `src/daemon/tools/builtins/test/index.ts`
- **[[c16]]** `code` `src/daemon/tools/builtins/git/op-table.ts`
- **[[c17]]** `code` `src/daemon/tools/builtins/k8s/index.ts`
- **[[c18]]** `code` `src/daemon/tools/builtins/cloud/aws/cloudformation.ts`
- **[[c19]]** `code` `src/daemon/tools/builtins/cloud/aws/lambda.ts`
- **[[c20]]** `code` `src/daemon/tools/builtins/cloud/gcp/functions.ts`
- **[[c21]]** `code` `src/daemon/tools/builtins/cloud/gcp/secrets.ts`
- **[[c22]]** `code` `src/workflow/team/handoff.ts`
- **[[c23]]** `code` `vscode-plugin/src/panels/__tests__/scratch-dated-t10-native.test.ts`
- **[[c24]]** `code` `src/cli/services/connection-maintenance.ts`
- **[[c25]]** `code` `src/shared/source-actor-client.ts`
- **[[c26]]** `code` `src/daemon/managed-release-staging.ts`
- **[[c27]]** `code` `src/daemon/legacy-cutover-admission.ts`
