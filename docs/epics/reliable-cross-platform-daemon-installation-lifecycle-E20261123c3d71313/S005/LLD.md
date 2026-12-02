<!-- insrc:artifact LLD-c3d71313f34bce71-s5 -->

# LLD: STORY-c3d71313f34bce71-s5 — Delegate upgrade migrations to ordered hooks

## Summary

**Epic:** `reliable-cross-platform-daemon-installation-lifecycle`
**HLD base run:** `wf-1795612799378-x1xqpi`
**HLD effective hash:** `ca69fcdcd2b0...`
**Tracker:** [insors-ai/insrc#247](https://github.com/insors-ai/insrc/issues/247)

Upgrade migrations run as ordered check, run and test hooks inside the verified candidate daemon under S4's exclusive data lease. A durable journal and the wrapper's actual-exit receipt support explicit retry and gate normal activation. Fresh installs skip upgrade hooks, and verified migration proof survives later daemon restarts.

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

**Stories covered:** `s1`, `s2`, `s3`, `s4`

No prior BUILD is marked approved in this checkout, but its actual implementation and recorded build evidence exist. S1 supplies immutable exact manifest/inventory and manager coordination with a separate private runtime and operation-scoped verification. S2 supplies the same candidate through accepted exact dev provenance and source ancestry. S3 performs consented dependency handling and its cleanup applies solely to interrupted early first install. S4 already implements preapplication admission, exclusive lease, wrapper-observed receipt and two-stage activation. Source inspection found first install also enters migration today, runner availability is checked only after disruption, current admission can be replaced before future starts need original journal proof, positively pre-spawn migration failures lack a recovery record, and installed predecessor control may lack the migration peer. These are concrete integration constraints, not platform qualification.

**Sources:**
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S001/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S002/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S003/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t12.md
- src/installer/manager.ts
- src/installer/production-peers.ts
- src/installer/manager-entry.ts

## 2. HLD context

> See **HLD-c3d71313f34bce71** § 2. Framework summary

**Rollout phase:** D — delegated upgrades
**Consumes:** `sc1` (Installation and release identity), `sc2` (Manager command and operation state), `sc3` (Dependency report and consent), `sc4` (Daemon shutdown and readiness), `sc5` (Ordered upgrade hook delegation), `sc6` (Local transport and explicit installation home)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Own the foundational manifest, controller/operation/consent/hook/transport contracts because every branch already depends on s1. Private implementation covers bootstrap, runtime/payload integrity, bundle preparation/publication, platform lock adapter and atomic install records. Later stories implement lifecycle, checks and hooks behind these contracts. The canonical scripts and interactive installer mode are shared with manual invocation and both IDEs; terminal prompts and durable results are part of this foundation. Include the selected release's installed TUI entry/assets in the payload and default successful interactive installer-to-TUI handoff. The s1 LLD must explicitly reserve ManagerAction.install to the shared terminal bootstrap script and forbid IDE-adapter invocation. DEF traceability: E20261123c3d71313:S001:FR001 and this story's DEF acceptance criteria apply unchanged. Resolve manifest runtime identity through the private live-downloaded runtime store; remove publisher duplication of tools/node and runtime archives, update probes/launchers/inventory validation and preserve digest/target checks. — owns `sc1`, `sc2`, `sc3`, `sc5`, `sc6`, `sc7`
- `s2`: Private dev checkout/branch sync, lockfile installation and native build preparation; returns the same immutable prepared candidate. It does not define a second lifecycle or migration engine. Include the selected release's installed TUI entry/assets in the payload and default successful interactive installer-to-TUI handoff. DEF traceability: E20261123c3d71313:S002:FR001 and this story's DEF acceptance criteria apply unchanged. Build with the identity-bound separately installed Node/npm; omit runtime archives/distributions from prepared dev payloads and share s1 runtime resolution.
- `s3`: Private platform dependency detection, user-level Ollama installation and agent CLI recommendations. It implements foundational reports/consent and never auto-installs agent CLIs. DEF traceability: E20261123c3d71313:S003:FR001 and this story's DEF acceptance criteria apply unchanged. Download the official pinned Ollama asset live only after consent; do not package Ollama or models. Preserve independent Node foundation ownership and disclose downloaded versus installed size.
- `s4`: Private daemon start/readiness, boot guard integration, shutdown drain/immediate exit and exit-completion launcher wrapper; transport is shared. No delivery sync/build on start and no signal/PID daemon control. DEF traceability: E20261123c3d71313:S004:FR001 and this story's DEF acceptance criteria apply unchanged. — owns `sc4`
- `s6`: Private VS Code native terminal open/focus/launch integration, duplicate-action handling and post-install reconnect. It invokes the shared script and leaves all install prompts/output in that terminal, including after failure. Existing ordinary lifecycle and upgrade-consent UI remains thin. Successful installation automatically enters the installed TUI in that same terminal; the IDE only reconnects/status-checks and does not require a second click. DEF traceability: E20261123c3d71313:S006:FR001 and this story's DEF acceptance criteria apply unchanged.
- `s7`: Private JetBrains native terminal open/focus/launch integration with the same script, stdin/output and post-install readiness behavior as VS Code; no independent wizard or hidden install. Preserve background activation/control and Windows IPC bridge for ordinary daemon operations. Successful installation automatically enters the installed TUI in that same terminal; the IDE only reconnects/status-checks and does not require a second click. DEF traceability: E20261123c3d71313:S007:FR001 and this story's DEF acceptance criteria apply unchanged.
- `s8`: Private isolated VM/runner fixtures, target matrix evidence and release qualification results, including real Windows named-pipe behavior and preservation of host v2 daemon. Terminal-install parity checks cover each IDE and manual invocation, paths with spaces/Unicode, missing terminal support, declined Ollama, Ctrl+C/close, duplicate windows, retained output and readiness-confirmed completion. Verify successful install enters TUI in the original terminal, install lock is released before TUI use, TUI exit leaves daemon running, and failure/cancellation never opens TUI. DEF traceability: E20261123c3d71313:S008:FR001 and this story's DEF acceptance criteria apply unchanged. Verify fresh live dependency acquisition and verified runtime reuse in both modes, application/IDE archives excluding Node/Ollama, decline/offline/digest failure behavior and resolved-runtime launch on each enabled target.

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `HookReference`

```typescript
interface HookReference { id: string; version: string; module: string }
```

**Parameters:**
- `input: unknown` — Immutable ordered hook identity.; untrusted wire input is schema-validated before use.

**Returns:** `HookReference` — Immutable ordered hook identity.

**Preconditions:**
- Candidate identity/inventory and module containment validated by s1.
- Unique id/version entries retain manifest order.

**Postconditions:**
- No dependency sorting, remote hook endpoint, arbitrary external module path or implicit migration discovery.

### 3.2 `MigrationContext`

```typescript
interface MigrationContext { installationId: string; operationId: string; fromReleaseId?: string; toReleaseId: string; dataHome: string }
```

**Parameters:**
- `input: unknown` — Exact upgrade scope passed to all hook methods.; untrusted wire input is schema-validated before use.

**Returns:** `MigrationContext` — Exact upgrade scope passed to all hook methods.

**Preconditions:**
- Operation admitted and incumbent stopped through s4 completion proof.
- Candidate acquires exclusive daemon-owned data lease before opening stores.
- First admitted upgrade and explicit reconciled same-candidate retry are valid. Fresh installation has no predecessor and skips the upgrade-hook API.

**Postconditions:**
- Same from/to identity survives retry; manager/IDE never open LMDB/Lance.
- Migration-only mode does not start normal indexing/model/workflow services.

### 3.3 `UpgradeHook`

```typescript
interface UpgradeHook { check(context: MigrationContext): Promise<HookDecision>; run(context: MigrationContext): Promise<void>; test(context: MigrationContext): Promise<HookValidation> }
```

**Parameters:**
- `input: unknown` — Delegated local in-process migration.; untrusted wire input is schema-validated before use.

**Returns:** `UpgradeHook` — Delegated local in-process migration.

**Errors:**
- `migration-hook-failed` when Method throws, times out, exits or validation returns passed=false.

**Preconditions:**
- check/test are validation/applicability operations; run owns mutation and recovery policy.
- Hook modules loaded only from the verified candidate; trusted code is not claimed sandboxed.

**Postconditions:**
- Serial manifest order; no later hook on check/run/test failure.
- Record run-started before run; require test after any possibly executed unvalidated run.
- An unstarted not-needed hook skips cleanly; retry not-needed never erases pending test obligation.

### 3.4 `HookValidation`

```typescript
interface HookValidation { passed: boolean; detail: string }
```

**Parameters:**
- `input: unknown` — Evidence supplied by a hook's test method.; untrusted wire input is schema-validated before use.

**Returns:** `HookValidation` — Evidence supplied by a hook's test method.

**Preconditions:**
- Hook has the exact admitted context and exclusive data owner.

**Postconditions:**
- Only passed=true can complete an unvalidated run; diagnostics preserve false/exception stage.

## 4. Data model changes

### 4.1 `Migration-only boot mode` — new

The installed candidate's out/daemon/upgrade-hooks.js implements runUpgradeHooks through the existing dispatch. S4 verifies the release and private runtime, obtains live spawn/lease/store admission, and provides the held DaemonDataLease before any hook module or application store opens. Resolve hook modules inside the candidate and verify their inventory digests. Open only hook-required daemon-owned resources. Use the existing lease close barrier and let the wrapper observe actual exit. Normal boot opens no hooks. Bound observation time. A deadline leaves a potentially live owner uncertain.

**Call sites:**
- `src/daemon/index.ts`
- `src/daemon/managed-boot.ts`
- `src/installer/daemon-data-lease.ts`
- `src/installer/lifecycle-peer.ts`

### 4.2 `Operation-owned hook journal` — new

One installation has at most one unresolved manager operation. Each admitted migration operation owns at most one private atomic hook journal. It binds installation, operation, from/to release, candidate inventory and exact admitted session and revision. Ordered entries bind manifest index, id/version, module digest, stage, runStarted, testPassed and bounded diagnostics. The candidate alone writes the journal under S4's exclusive data lease. The manager alone writes controller state. Persist run-started before mutation, retain it through retry until test passes, and rebind the validated prefix to a fresh session only after prior session reconciliation. A retry check of not-needed after a possibly executed run still requires test. Stage notices and controller projection provide diagnostics. Journal and wrapper-observed exit plus released ownership provide validation evidence.

**Call sites:**
- `src/installer/manager.ts`
- `src/installer/peer-contracts.ts`
- `src/installer/lifetime-receipts.ts`

### 4.3 `Retained validation and explicit retry` — new

Before granting normal activation, the lock-owning manager records an atomic private completion reference from the exact installation and candidate inventory to the original migration operation, validated journal and wrapper exit receipt. Retain it through activation-admission replacement and subsequent start/stop/restart operations. Verify it before normal activation or later cold start. Corrupt, inconsistent or missing upgrade proof blocks. After manager exit, an already admitted candidate may finish its journal and close stores. A new manager must reconcile the prior receipt, lease and journal before allowing same-candidate retry. Positively known pre-spawn failure may leave a protected admission-bound no-spawn record and permit fresh admission. Ambiguous launch, missing receipt after possible spawn, and held or unknown ownership stay blocked. Distinguish first-install preparation cleanup from upgrade retry. Project the exact failing hook and stage through existing operation fields.

**Call sites:**
- `src/installer/manager.ts`
- `src/installer/peer-contracts.ts`
- `src/installer/production-peers.ts`
- `src/installer/lifecycle-peer.ts`

### 4.4 `Install and predecessor eligibility` — invariant-change

Fresh installation has an explicit no-predecessor outcome, performs zero upgrade-hook imports or calls, and requires positive never-started lifecycle evidence and normal activation admission. An upgrade with zero applicable hooks records a validated no-migration result. Bundle and dev use the same migration capability and published runner with the candidate's verified separate Node runtime. Verify exact runner and hook inventory, predecessor and control/retry capability before incumbent shutdown. Support a managed predecessor with compatible controller, launcher, shutdown/exit proof and manager that can initiate and retry the operation. Bundle explicitly declares that predecessor. Dev requires verified managed source receipt and accepted ancestry on the existing configured source. Explicit recovery uses the installed compatible manager's retry-migration action and names the original operation. Diagnose unsupported legacy or non-capable paths before cutover. Qualify representative populated managed predecessors in both modes. The host v2 installation stays outside the migration run.

**Call sites:**
- `src/installer/manager.ts`
- `src/installer/manager-entry.ts`
- `src/installer/production-peers.ts`
- `src/installer/dev-git.ts`
- `src/installer/dev-payload.ts`
- `scripts/package-installer.mjs`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc1` | consumes | Consume exact immutable candidate, inventoried module digest, supported predecessor provenance and its independently verified private runtime. |
| `sc2` | consumes | Publish stage/blocked outcome via existing operation state; explicit same-candidate retry. |
| `sc3` | consumes | Consume dependency readiness after consent handling. Keep S3 cleanup confined to interrupted first-install preparation. |
| `sc4` | consumes | Require incumbent exit and exclusive ownership release before data open. |
| `sc5` | consumes | Execute the foundation-owned check/run/test contract serially; do not redesign it. |
| `sc6` | consumes | Honor explicit home and user-scoped local control endpoints. |

## 7. Error paths

**Error cases**

- **Hook method fails or test is false** (recoverable)
  - Detection: Method result/exception, deadline or child exit plus durable stage indicates failure.
  - Response: Record exact hook/version/stage as blocked and stop later hooks/startup.
  - User impact: User sees actionable diagnostics and explicit retry.
- **Candidate or context changes on retry** (recoverable)
  - Detection: Journal identity/digest/order does not match admitted operation.
  - Response: migration-context-conflict; do not import hooks or touch data.
  - User impact: New upgrade cannot silently replace a failed migration.
- **Check says not-needed after an interrupted run** (recoverable)
  - Detection: Journal has runStarted without testPassed.
  - Response: Run required validation anyway; failure stays blocked.
  - User impact: Partial mutation is not mistaken for completed migration.
- **Data owner unavailable or stores fail to close** (recoverable)
  - Detection: Exclusive lease/store-health/close or observed exit evidence fails.
  - Response: Blocked/uncertain outcome; no normal start or manager DB access.
  - User impact: No simultaneous store ownership.
- **Unsupported predecessor or missing migration capability** (recoverable)
  - Detection: Preflight cannot verify the prepared runner inventory, predecessor receipt, or compatible control and recovery path.
  - Response: Reject the exact candidate before dispatching incumbent shutdown.
  - User impact: The incumbent remains available with a specific incompatibility diagnosis.
- **Migration launch stopped before a child could spawn** (recoverable)
  - Detection: The launch path reports positively known pre-spawn failure for the exact persisted admission.
  - Response: Retain protected no-spawn proof and allow explicit same-candidate retry after validating that proof. Ambiguous launch still requires the S4 receipt and released ownership.
  - User impact: A positively known pre-spawn failure need not strand the upgrade.
- **Retained migration completion is invalid** (recoverable)
  - Detection: The completion reference, journal or exit receipt disagrees with the selected release's exact inventory and original session.
  - Response: Block activation or cold start with actionable recovery diagnostics.
  - User impact: A stale or damaged proof cannot open data under an unverified release.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| All clean checks return not-needed | Skip runs and report validated no-op; no hook on ordinary startup. |
| Hook run completed but test response was lost | Retry reconciles exact journal and requires test; no automatic destructive rerun. |
| Hook needs manual recovery | Expose hook-owned instructions; framework provides no generic data policy. |
| Fresh install of a release carrying upgrade hooks | Prove never-started home and record fresh-install eligibility. Invoke no upgrade-hook method. |
| Successful upgrade followed by stop and a new start operation | Locate and verify the original migration completion reference. Ordinary startup invokes zero hooks. |

**Invariants to preserve**

- Remain inside s5 boundary; no elevated commands, PID/kill daemon fallback, direct cloud LLM REST, or host v2 daemon mutation. [[c1]]
- Approved HLD shared contracts, terminal-only install and success-to-TUI handoff remain unchanged. [[c2]]
- DEF E20261123c3d71313:S005:FR001 and this story acceptance criteria apply unchanged. [[c3]]

## 8. Test strategy

**Test framework:** `node:test + node:assert/strict; canonical *.test.ts coordinator. Real platform/IDE qualification is recorded separately and not inferred from fakes.`

**Test levels**

- **contract** — Verify delegation/order/context and the pending-validation invariant.
  - Subjects: `skip/needed/exception/false-test paths`, `same-candidate retry`, `no graph or implicit rollback policy`
- **integration** — Exercise actual candidate process/store ownership and durable journal crash points.
  - Subjects: `crash before/after run-started/run/test/commit`, `not-needed after partial run still tests`, `normal boot blocked`, `later hooks never execute after failure`, `First upgrade admits migration-only boot, while ordinary startup and forged/stale admission fail.`, `Manager self-exit before/after run-started/run/test/final journal; surviving candidate finish, held/unknown lease and missing-exit cases; no duplicate run or stale controller write.`, `Manager exits during hook run/test; candidate finishes; wrapper receipt plus journal permits exact recovery. Zero-exit without validated tests never activates.`, `Fresh install with populated migration manifest invokes zero hooks. Candidate runner missing or incompatible is rejected before incumbent shutdown. Successful migration survives activation admission replacement, manager interruption and subsequent cold start.`, `Known pre-spawn migration failure recovers only with exact proof. Distinguish uncertain launch, missing receipt, store close failure and corrupt retained validation. Exercise real installed manager composition in both bundle and dev flows.`
  - Fixtures: `Disposable registered graph/Lance state, hook fixtures and self-exiting child processes.`
- **live** — Qualify native integration and supported predecessor paths on isolated target environments during epic qualification. S4 macOS VM remains failed until the combined macOS pass.
  - Subjects: `no concurrent old/candidate stores`, `hook-owned migration recovery`, `startup only after validated completion`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `ordered-check-skip-run-test`, `unique-hook-reference-validation`, `first-upgrade-migration-admission` |
| `ac2` | `check-run-test-failure-blocks-later-and-startup`, `false-test-and-process-interruption-diagnostics`, `manager-exit-candidate-alive-blocks-second-runner`, `missing-runner-rejected-before-shutdown`, `retained-journal-with-failed-close-cannot-activate` |
| `ac3` | `same-candidate-explicit-retry`, `partial-run-not-needed-still-tests`, `hook-owned-recovery-only`, `durable-journal-reconcile-after-owner-death`, `mandatory-receipt-and-journal-recovery`, `exit-code-not-migration-validation`, `known-migration-no-spawn-versus-uncertain-launch`, `retry-through-installed-predecessor-manager`, `retained-proof-after-activation-admission-replaced` |
| `ac4` | `ordinary-start-no-hooks`, `no-applicable-upgrade-noop`, `bundle-dev-same-runner`, `ordinary-boot-denied-but-admitted-first-migration-allowed`, `fresh-install-never-imports-upgrade-hooks`, `cold-start-after-stop-verifies-original-migration-without-running-hooks` |
| `ac5` | `supported-predecessor-representative-state`, `unsupported-predecessor-before-mutation`, `no-generic-delete-rebuild-policy`, `managed-bundle-and-dev-predecessors-with-representative-data`, `incompatible-manager-or-predecessor-rejected-before-quiesce` |

## 9. Alternatives considered

### 9.1 a1: Ordered hook list with one stage journal — **CHOSEN**

Execute the manifest list serially with exact-operation stage receipts.

The candidate daemon reads ordered unique hook references and one small operation-bound journal. Each hook decides applicability and owns its work/validation; the runner only enforces sequencing and startup blocking.

Retry reuses the immutable candidate and source identity, reconciles prior run/test stage, and never skips required validation.

### 9.2 a2: One receipt file per hook invocation

Separate hook-stage receipts, assembled into an operation outcome.

Use the same ordered hook interface but persist independent invocation files for each hook/version/stage. The runner assembles their valid prefix before starting the next hook.

This can retain more detailed history but introduces multi-file completeness and cleanup rules in addition to the required operation identity.

**Rejected because:** Independent stage files need a durable aggregation protocol to prove ordering and completeness after interruption.

## 10. References

- **[[c1]]** `doc` `AGENTS.md`
- **[[c2]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/HLD.md`
- **[[c3]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/DEF.md`
- **[[c4]]** `analyze-bundle` `src/daemon/index.ts`
- **[[c5]]** `analyze-bundle` `src/db/graph/store.ts`
- **[[c6]]** `analyze-bundle` `src/daemon/server.ts`
- **[[c7]]** `prior-artifact` `.insrc/artifacts/AMD-c3d71313f34bce71-1.json`
- **[[c8]]** `prior-artifact` `.insrc/artifacts/AMD-c3d71313f34bce71-2.json`
- **[[c9]]** `prior-artifact` `.insrc/artifacts/AMD-c3d71313f34bce71-3.json`
- **[[c10]]** `prior-artifact` `.insrc/artifacts/AMD-c3d71313f34bce71-4.json`
- **[[c11]]** `code` `src/installer/contracts.ts`
- **[[c12]]** `code` `src/installer/manager.ts`
- **[[c13]]** `code` `src/installer/peer-contracts.ts`
- **[[c14]]** `code` `src/installer/production-peers.ts`
- **[[c15]]** `code` `src/installer/manager-entry.ts`
- **[[c16]]** `code` `src/installer/lifecycle-peer.ts`
- **[[c17]]** `code` `src/installer/daemon-data-lease.ts`
- **[[c18]]** `code` `src/installer/dev-git.ts`
- **[[c19]]** `code` `src/installer/terminal-install.ts`
- **[[c20]]** `doc` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t12.md`
- **[[c21]]** `doc` `docs/standalone/admit-daemon-stop-without-unrelated-installer-E2026120173886d30/ISSUE.md`

## Citations

- **[[c1]]** `doc` `AGENTS.md`
- **[[c2]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/HLD.md`
- **[[c3]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/DEF.md`
- **[[c4]]** `analyze-bundle` `src/daemon/index.ts`
- **[[c5]]** `analyze-bundle` `src/db/graph/store.ts`
- **[[c6]]** `analyze-bundle` `src/daemon/server.ts`
- **[[c7]]** `prior-artifact` `.insrc/artifacts/AMD-c3d71313f34bce71-1.json`
- **[[c8]]** `prior-artifact` `.insrc/artifacts/AMD-c3d71313f34bce71-2.json`
- **[[c9]]** `prior-artifact` `.insrc/artifacts/AMD-c3d71313f34bce71-3.json`
- **[[c10]]** `prior-artifact` `.insrc/artifacts/AMD-c3d71313f34bce71-4.json`
- **[[c11]]** `code` `src/installer/contracts.ts`
- **[[c12]]** `code` `src/installer/manager.ts`
- **[[c13]]** `code` `src/installer/peer-contracts.ts`
- **[[c14]]** `code` `src/installer/production-peers.ts`
- **[[c15]]** `code` `src/installer/manager-entry.ts`
- **[[c16]]** `code` `src/installer/lifecycle-peer.ts`
- **[[c17]]** `code` `src/installer/daemon-data-lease.ts`
- **[[c18]]** `code` `src/installer/dev-git.ts`
- **[[c19]]** `code` `src/installer/terminal-install.ts`
- **[[c20]]** `doc` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t12.md`
- **[[c21]]** `doc` `docs/standalone/admit-daemon-stop-without-unrelated-installer-E2026120173886d30/ISSUE.md`
