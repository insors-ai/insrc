<!-- insrc:artifact LLD-e6ab560bd85d30c1-s1 -->

# LLD: STORY-e6ab560bd85d30c1-s1 — Enable exact installer candidate qualification before publication

## Summary

**Epic:** `enable-exact-installer-candidate-qualification-before`
**HLD base run:** `wf-1796466538792-exa3ov`
**HLD effective hash:** `d820b7ae3bc9...`

Prepare production installer bundles and IDE packages under a private owner before running native qualification. Publish only a detached record that binds verified qualification to the exact artifacts the guests used. The live runner must prove actual artifact consumption and successful cleanup before the publisher can promote the candidate.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Diagrams](#5-diagrams)
6. [Error paths](#6-error-paths)
7. [Test strategy](#7-test-strategy)
8. [Migration](#8-migration)
9. [Alternatives considered](#9-alternatives-considered)
10. [References](#10-references)

## 1. Epic impact analysis

**Does not apply**: Standalone bugfix. S8 was inspected as consuming context.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `packageInstaller`

```typescript
packageInstaller(run: BuildRun, scope: ProcessScope, request: StageCandidateRequest | PromoteCandidateRequest): Promise<SealedInstallerCandidate | InstallerPublication>
```

**Parameters:**
- `run: BuildRun` — Proves canonical native writer ownership.
- `scope: ProcessScope` — Owns packaging and probe subprocesses.
- `request: StageCandidateRequest | PromoteCandidateRequest` — Separates private staging from evidence-gated publication.

**Returns:** `Promise<SealedInstallerCandidate | InstallerPublication>` — A private immutable artifact inventory or the finalized publisher output for an admitted candidate.

**Errors:**
- `InstallerError` when Target is deferred, source/runtime differs, package identity changes, evidence is invalid or commit of output cannot be verified.

**Preconditions:**
- Build from committed, clean, exact native source with pinned Node/npm and separate owned work and output areas.
- Staging uses the normal production input collector, ZIP limits, migration manifest validation and native dependency probes. It supplies no production admission record.
- Promotion requires a native release operator and reverified receipt plus exact private bytes.

**Postconditions:**
- Sealing records every artifact's digest and size and source/target identity. Private output has no GitHub upload manifest or public descriptor.
- Promotion revalidates target-native requirements, materializes the public descriptor and upload manifest atomically and copies sealed binaries, payloads, launcher and IDE archives without rebuilding, repacking, or mutation.
- The existing native binding publisher is invoked only once promotion is authorized. Neither stage publishes to a remote service.

### 3.2 `bindQualificationCandidateInputs`

```typescript
bindQualificationCandidateInputs(spec: ExactCandidatePhaseSpec, checkout: string): Promise<BoundCandidateInputs>
```

**Parameters:**
- `spec: ExactCandidatePhaseSpec` — Private sealed inventory, scenario, run identity and target expectations.
- `checkout: string` — Canonical checkout with the selected source identity.

**Returns:** `Promise<BoundCandidateInputs>` — Role-keyed verified file references and scoped access to exact bytes.

**Errors:**
- `InstallerError` when A role is missing, aliased, changed, outside the owned scope, of the wrong target or disagrees with the selected commit or baseline.

**Preconditions:**
- Candidate and compatible predecessor are distinct immutable release identities. Supply a real published predecessor or a privately staged compatible predecessor with independently pinned source and bytes.
- Verify native environment, pinned runtime, protected installation sentinel, absence of competing actor and each role before any candidate program launches.

**Postconditions:**
- The driver sees only verified, role-bound inputs from the exact inventory. Retain observed byte identities again at consumption rather than counting a preflight check as live coverage.

### 3.3 `runInstallerQualificationPhase`

```typescript
runInstallerQualificationPhase(spec: ExactCandidatePhaseSpec): Promise<ExactCandidatePhaseResult>
```

**Parameters:**
- `spec: ExactCandidatePhaseSpec` — One registered native scenario, bound candidate set and owned guest paths.

**Returns:** `Promise<ExactCandidatePhaseResult>` — A retained phase receipt recording actual artifact consumption, outcomes and cleanup.

**Errors:**
- `InstallerError` when The phase has no trusted local admission, no exact live execution, unsafe target paths, missing evidence, timeout, or uncertain ownership.

**Preconditions:**
- Require a declarative registered native action and no caller-selected substitute test as the release proof.
- The isolated driver provisions the private per-run delivery access before launching the same shipped installer and native IDE packages. A capability is scoped to the runner's actor, candidate digest, scenario, and owned home. A hint in arguments or environment cannot grant admission.
- Use a runner-owned transport adapter at the existing request boundary. Any private provider is limited to the exact requested resolved roles. Run actual managers, daemon, terminal script, IDE packages and update through their installed candidate path with no rewrites or fixture stand-ins.

**Postconditions:**
- The receipt identifies actual downloads and installed/runtime identities, retains exit and readiness evidence, and proves the incumbent and candidate transitions with the real IDE terminal where selected.
- The phase records fixture and exact candidate runs in distinct scopes. Only exact guest outcomes with complete owned closure and stable host sentinel are usable for promotion.

### 3.4 `parseReleaseDescriptor`

```typescript
parseReleaseDescriptor(input: unknown, expected: ReleaseDescriptorExpectation): ReleaseDescriptor
```

**Parameters:**
- `input: unknown` — External release descriptor or an existing installed receipt's descriptor projection.
- `expected: ReleaseDescriptorExpectation` — Target, predecessor and, for newly promoted public discovery, a matching qualified publication record.

**Returns:** `ReleaseDescriptor` — Verified consumer descriptor with exact release and asset identities.

**Errors:**
- `InstallerError` when Evidence or qualified publication record is missing or mismatched for new public delivery, schema invalid, or candidate-only input is supplied.

**Preconditions:**
- Public discovery continues to use the configured authenticated GitHub release authority and rejects drafts. Public installer bootstrap resolves promotion metadata from the same configured release authority before executing staged controls.
- Keep the existing legacy published descriptor validator and installed receipt read path. The newer content and promotion records are explicitly versioned and never enter the legacy parser through fallback.

**Postconditions:**
- The same byte identity is recovered in public and privately admitted executions. Installed restart and local TUI need no new network admission when operating on an already verified installation.

### 3.5 `verifyInstallerAssets`

```typescript
verifyInstallerAssets(files: InstallerAssetBytes, expectedTarget: InstallerTarget): InstallerAssetVerification
```

**Parameters:**
- `files: InstallerAssetBytes` — Exact immutable script, descriptor content and installer metadata embedded in an IDE package.
- `expectedTarget: InstallerTarget` — Native target selected for the packaged extension.

**Returns:** `InstallerAssetVerification` — Target and installer byte identity used by the existing terminal launcher.

**Errors:**
- `Error` when Unknown metadata version, wrong target, mismatched bytes or invalid script controls.

**Preconditions:**
- Use the same immutable content serializer and asset verifier for both VSIX and JetBrains ZIP staging. Prepublication archive production uses separate private writer admission; public export still requires promotion.

**Postconditions:**
- The final archives contain the same exact script and immutable content metadata exercised in guests. No promotion-time changes to IDE ZIP or VSIX bytes. The script independently checks the public admission boundary when started on a normal host.

## 4. Data model changes

### 4.1 `SealedInstallerCandidate` — new

Publisher-owned immutable inventory. Each set binds exactly one native target including measured baseline, exact predecessor and successor IDs and commits, a pinned dev predecessor and successor commit plus repository/branch, and the verified runtime identity. Required role entries bind byte counts and SHA-256 for the two bundle archives, their content manifests, successor script/bootstrap/native control, runtime archive and executable, both actual IDE archives, and predecessor IDE packages when the IDE-upgrade row requires them. Each role has one owned canonical path. Derive the identity from canonical target, source, release and ordered role sizes/digests without workspace-specific paths. Keep actual source provenance and promotion lane separate from the immutable inventory.

**Call sites:**
- `scripts/package-installer.mjs:194`
- `scripts/run-installer-qualification.mjs:46`
- `vscode-plugin/scripts/installer-package.ts:15`
- `jetbrains-plugin/scripts/installer-package.ts:20`

### 4.2 `ExactCandidatePhaseReceipt` — new

One retained, versioned receipt per admitted run identity and selected target/mode/surface/scenario. Each references one sealed inventory digest and owns its observations and raw evidence references. Record native OS/kernel/architecture/baseline, selectable genuine artifacts and observed digests before launch and during consumption, runtime, actual predecessor and successor transitions, complete outcome, bounded deadlines, verified owner closure and before/after host sentinel. A set can have many phase receipts. Rechecks have distinct run IDs and preserve historical failures. Missing, skipped, incomplete, ambiguous or mixed-candidate rows have no promotion credit.

**Call sites:**
- `scripts/run-installer-qualification.mjs:80`
- `scripts/run-installer-qualification-cycle.mjs:38`
- `scripts/__tests__/installer-qualification-preflight.test.ts`

### 4.3 `InstallerPublication` — new

The publisher owns an atomic promotion record for one exact set and one native target. It binds a complete required set of qualified receipts, selected release content digest, distributable file roles and controlled release authority. The public delivery record is external to the payload, immutable IDE archives, and installer script. Store the qualifying release object and inventory digests without recursion. Keep new content-only metadata recognizable and inadmissible as a legacy qualified descriptor. Publish metadata only through the normal operator's promotion output.

**Call sites:**
- `scripts/package-installer.mjs:194`
- `scripts/package-installer-control.mjs:9`
- `src/installer/release-descriptor.ts:41`
- `src/installer/bundle-delivery.ts:9`
- `vscode-plugin/src/installer-assets.ts:49`

### 4.4 `NativeQualification` — invariant-change

Preserve native execution, lock exclusion, interrupted replacement, pinned runtime smoke and live install/upgrade obligations. Promotion derives these outcomes from verified owner-produced phase receipts for the exact target and native add-on. Legacy boolean-only declarations cannot promote staged candidate artifacts. Windows stays deferred.

**Call sites:**
- `src/installer/native-qualification.ts:14`
- `scripts/package-installer-control.mjs:9`
- `scripts/package-installer.mjs:194`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Error paths

**Error cases**

- **Target, source, prerequisite or candidate member differs** (recoverable)
  - Detection: Verify exact commit, branch and origin, target and ABI, required role coverage, owned canonical paths, file size and digest before launch and at consumption.
  - Response: Stop admission and retain the mismatched role and observed identity. Stage a new immutable candidate for intentional input changes.
  - User impact: The previously selected or published release stays available.
- **Private candidate arrives in a normal release or IDE launcher path** (recoverable)
  - Detection: Compare distinct content and publication formats and require the normal authority's matching promotion record. Validate runner capability out of band for candidate execution.
  - Response: Reject candidate admission before normal managed control execution. Never retry through legacy parsing, public draft fetching or alternate trust.
  - User impact: The user sees that the release is unavailable or unqualified.
- **A test suite passes without executing the exact candidate** (recoverable)
  - Detection: Require explicit per-role consumption and target outcome evidence for registered live rows. Reject missing evidence, fixture scope, generic test exit and caller Boolean assertions.
  - Response: Retain the phase as unavailable or failed and withhold promotion.
  - User impact: Fixture checks remain usable for diagnosis.
- **Timeout, interrupted process or cleanup uncertainty** (recoverable)
  - Detection: Use retained supervisor, child closure records, native ready/exit evidence and host sentinel to distinguish final closure from unknown ownership.
  - Response: Record the actual partial result, keep any ambiguous ownership locked, and resume missing scenarios only after positive closure. Do not start a later writer over the same owned state.
  - User impact: The recheck can resume without rewriting successful or failed history.
- **Changed or inconsistent evidence at promotion** (recoverable)
  - Detection: Revalidate exact candidate, runner provenance, signed-in or native baseline where required, phase/evidence digests, source cohort and copies inside staging. Use owner-controlled file handles and verify inodes and digests across copy and commit.
  - Response: Discard only the uncommitted promotion attempt if its owners have closed. Retain source candidate and both observations. Do not expose a partial release directory.
  - User impact: No public artifact becomes selectable from the failed attempt.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A real compatible predecessor is already published and has a legacy qualified descriptor. | Read its existing trusted descriptor and exact release bytes using the preserved legacy path. Carry its observed package and commit identities into the new candidate set. |
| The first controlled upgrade needs two staged production builds. | Build separate commits with compatible releases and pin their independent provenance. If either build cannot execute under the isolated transport or no real compatible predecessor exists, record the row unavailable. |
| A local host test fails on both old and candidate checkouts. | Retain the observed outcomes in the host baseline. Release-specific registered scenarios require actual positive evidence; unrelated baseline failure is not promotion evidence. |
| Repeated promotion of an identical fully qualified set or an attempted reuse of the same release ID for different bytes. | Idempotently reuse the same verified output when all identities match. Reject conflicts atomically. |
| Installed offline start and a legacy managed release already running. | Use its existing verified receipt/runtime paths. No new network or migration dependency is introduced for normal installed lifecycle. |

**Invariants to preserve**

- Existing target-native execution, lock exclusion, interrupted replacement, pinned runtime and live install/upgrade requirements remain independently mandatory. [[c1]]
- Ordinary delivery does not admit private candidates. Preserve qualified legacy descriptor checks for already supported published/installed artifacts. [[c2]]
- Packaged IDEs select one canonical host-target launcher and retain installer asset identity through launch. [[c3]]
- Retained guest phases preserve host isolation, timing/cleanup ownership and immutable evidence. [[c4]]

## 7. Test strategy

**Test framework:** `Use the existing TypeScript Node test runner, repository test-harness coordinator, publisher and retained qualification suites. Use packaged VS Code/JetBrains hosts in target guests for live cases, keeping their own prior fixture results. Focused tests accompany each task and full suites run at the story endpoint.`

**Test levels**

- **contract** — Freeze the immutable candidate identity and enforce the distinct admission contracts.
  - Subjects: `sealed-candidate-inventory-rejects-role-digest-and-target-mismatch`, `normal-installer-and-ide-reject-unpromoted-candidate`, `installed-legacy-offline-control-and-deferred-windows`
  - Fixtures: `Versioned content and promotion records with exact and mismatching identities.`, `Previously verified installed receipt and representative draft release metadata.`
- **integration** — Build private production-shaped artifacts while native qualification is absent, then prove promotion cannot expose changed or unqualified bytes.
  - Subjects: `private-native-stage-uses-production-artifacts-without-publication-output`, `promotion-rejects-fixtures-boolean-evidence-and-incomplete-or-mixed-receipts`, `promotion-retains-exact-payload-launcher-and-ide-archive-digests`, `promotion-conflict-interruption-and-idempotent-retry`
  - Fixtures: `Exact native publisher input with known source, verified runtime and two compatible release versions.`, `Local release authority and exact candidate verifier, with retained scope closure.`
- **live** — Run exact staged predecessors and successors on measurable native targets using real IDE and terminal behavior.
  - Subjects: `native-macos-exact-candidate-predecessor-upgrade-and-ide-consumption`, `native-linux-exact-candidate-predecessor-upgrade-and-ide-consumption`, `native-receipt-rejects-preflight-only-execution-and-unclosed-actor`
  - Fixtures: `Owned macOS UTM and Linux OrbStack guests, actual supported native baseline and full production archive/runtime/package inventory.`, `Private scoped artifact transport and real desktop sessions for VS Code and JetBrains.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `sealed-candidate-inventory-rejects-role-digest-and-target-mismatch`, `private-native-stage-uses-production-artifacts-without-publication-output` |
| `ac2` | `native-macos-exact-candidate-predecessor-upgrade-and-ide-consumption`, `native-linux-exact-candidate-predecessor-upgrade-and-ide-consumption`, `native-receipt-rejects-preflight-only-execution-and-unclosed-actor` |
| `ac3` | `normal-installer-and-ide-reject-unpromoted-candidate`, `promotion-rejects-fixtures-boolean-evidence-and-incomplete-or-mixed-receipts`, `installed-legacy-offline-control-and-deferred-windows` |
| `ac4` | `promotion-retains-exact-payload-launcher-and-ide-archive-digests`, `promotion-conflict-interruption-and-idempotent-retry` |

## 8. Migration

**State before:** The publisher enters the live native evidence guard before package construction, and existing public descriptors and IDE metadata carry qualified publication markers. These boundaries are grounded in s1's publisher/native-evidence and delivery/IDE analysis.

**State after:** Private exact content exists before target execution. Promotion creates an external publication record and a qualified public descriptor using the existing consumer delivery shape. The exact payload, bootstrap and VSIX/ZIP files retain their sealed identities.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the private content inventory, exact candidate phase receipt and promotion writer, keeping active installations and published records in place. — ↩ rollbackable
2. Stage independent compatible predecessor and successor package sets and run each required native surface in disposable owned homes. Use versioned IDE content metadata for new archives and observe the real private admission path. — ↩ rollbackable
3. Enable public promotion only for the exact verified set. Emit an authoritative publication record and the qualified format-2 descriptor projection after evidence verification. Retain existing published and installed descriptors and permit delegating rollback to selection of the previous qualified release. — ↩ rollbackable

**Backward compat:** The private content shape and the new publication record are additive and separate. Existing qualified format-2 release descriptors stay readable. A newly promoted compatible release may export the existing qualified descriptor projection from the same evidence-bound sealed bytes, after promotion only. Existing installed stores and receipts remain readable, and local restart still uses the verified installed runtime. Older or independently supplied predecessors are eligible only if their real compatible upgrade can be exercised with isolated delivery. Retain unavailable outcomes when that proof cannot be made.

## 9. Alternatives considered

### 9.1 a1: Private candidate set with detached promotion — **CHOSEN**

Seal exact payloads and IDE packages once, then publish only after a matching guest receipt is verified.

Separate immutable byte identity from release admission. The publisher creates a private candidate set. An isolated target runner uses a narrowly scoped local admission for the same bytes, including the actual terminal script and both IDE archives. An authorized promotion operation emits the consumer-visible descriptor and publication record without repacking any tested binary or IDE archive.

### 9.2 a2: Dedicated prerelease authority

Serve each frozen candidate through an independently configured private release authority and promote exact bytes with a qualified authority record.

Create a separately trusted prerelease authority and explicit operator admission for the guest feed, with matching normal release feed activation after native evidence. Make both surfaces verify exact immutable identity while the authority owns where candidate artifacts can be resolved.

**Rejected because:** A second authority would add provisioning and trust requirements before qualified artifacts can be built.

## 10. References

- **[[c1]]** `code` `src/installer/native-qualification.ts:14`
- **[[c2]]** `code` `src/installer/release-descriptor.ts:41`
- **[[c3]]** `code` `vscode-plugin/src/installer-assets.ts:49`
- **[[c4]]** `code` `scripts/run-installer-qualification-cycle.mjs:38`
- **[[c5]]** `code` `scripts/package-installer.mjs:194`
- **[[c6]]** `code` `scripts/run-installer-qualification.mjs:46`
- **[[c7]]** `code` `src/installer/installed-receipt.ts:29`
- **[[c8]]** `code` `jetbrains-plugin/scripts/installer-package.ts:20`
- **[[c9]]** `prior-artifact` `docs/standalone/enable-exact-installer-candidate-qualification-before-E20261205e6ab560b/ISSUE.md`
- **[[c10]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/PLAN.md`
- **[[c11]]** `code` `src/installer/bundle.ts:87`
- **[[c12]]** `code` `scripts/package-installer-control.mjs:9`
- **[[c13]]** `code` `src/installer/__tests__/publisher.test.ts`
- **[[c14]]** `code` `scripts/__tests__/installer-qualification-preflight.test.ts`
