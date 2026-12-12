<!-- insrc:artifact LLD-fe2cd0ab52d3ed65-s1 -->

# LLD: STORY-fe2cd0ab52d3ed65-s1 — Correct WSL native qualification ownership and coverage

## Summary

**Epic:** `correct-wsl-native-qualification-ownership-coverage`
**HLD base run:** `wf-1797082197442-9htj5z`
**HLD effective hash:** `e7b06ae2cd5c...`

Correct the private WSL qualification harness so native cases execute an exact-byte, protected read-only view, fixture disposal retains the original live run identity, and credential coverage includes an actual overwrite. A fixed ephemeral privileged supervisor prepares and protects the view; application/native cases continue as the enrolled non-root user on the original qualified ext4 data fixtures. Fresh genuine qualification grants bind the revised harness and baseline policy; historical runs remain unchanged.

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

**Does not apply**: Standalone defect chain. Historical parent S1 implementation/evidence was read for impact; this does not imply an approved S1 BUILD.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal

### 3.1 `createWslNativeOwner`

```typescript
createWslNativeOwner(options: NativeOwnerOptions): NativeQualificationOwner
```

**Parameters:**
- `options: NativeOwnerOptions` — Existing candidate/runtime/record/live-scope/admission/harness callbacks plus a trusted fixed qualification-supervisor composition and evidence-export callback. No request-supplied command, admission success or deletion flags.

**Returns:** `NativeQualificationOwner` — Nonserializable open/recheck/run/close capability owning one protected view, original scope handles and retained actors. close completes evidence/export/disposal settlement once, or reports retained/refused state; no pathname receipt can recreate it.

**Errors:**
- `unavailable` when Required protected view, namespace, ext4 identity, fixed privileged setup, declared baseline or complete actor ownership cannot be established.
- `identity-drift` when Source/snapshot correspondence, mount, namespace, original run, context or executable image identity differs.
- `export-unconfirmed` when The exact pre-disposal evidence bytes have no durable read-back acknowledgement.
- `disposal-refused` when Original live authority or protected quarantine identity cannot be proven; preserve data and never reopen from a receipt.

**Preconditions:**
- Only trusted developer qualification composition; genuine WslAdmissionVerifier success and harness/subject equality precede fixture/view effects.
- The Windows controller authenticates the fixed privileged helper into fresh root-protected material before executing it; never run a mutable checkout script as root. No new public command, daemon IPC, setuid program, service or sudoers rule.
- Supervisor and original owner control peers/handles are kernel-bound to this invocation; generic caller JSON, arbitrary executable paths or reusable bearer receipts are not accepted.

**Postconditions:**
- One run owner retains original namespace/run FDs and context identity through all cases, both evidence exports and disposal; early actor closure does not release disposal authority.
- Protected execution view has no writable alias to source candidate/runtime/harness bytes, no original source hardlinks and no capabilities available to case users for mount/namespace changes.
- On failure, only proven owned actors/view resources are closed; fixture data remains retained unless the exact authorized disposal already began. Partial deletion is reported, never relabeled as success.

### 3.2 `runWslNativeSuite`

```typescript
runWslNativeSuite(input: { verifier: WslAdmissionVerifier; request: QualificationRequest; record: NativeCandidateRecord; owner: NativeQualificationOwner }): Promise<NativeSuiteResultV2>
```

**Parameters:**
- `input: { verifier; request; record; owner }` — Existing genuine qualification verifier, request, measured source record and trusted live owner; no product admission changes.

**Returns:** `Promise<NativeSuiteResultV2>` — Versioned case outcomes plus protected-view correspondence, declared image identity, exact actor closure, pre-disposal export acknowledgement, final disposal and owner-settlement evidence. qualification remains false; passed requires every gate and no skipped required case.

**Errors:**
- `unavailable` when Required protected view, namespace, ext4 identity, fixed privileged setup, declared baseline or complete actor ownership cannot be established.
- `identity-drift` when Source/snapshot correspondence, mount, namespace, original run, context or executable image identity differs.
- `export-unconfirmed` when The exact pre-disposal evidence bytes have no durable read-back acknowledgement.
- `disposal-refused` when Original live authority or protected quarantine identity cannot be proven; preserve data and never reopen from a receipt.

**Preconditions:**
- Preserve existing qualification/control/enrolled role checks and subject equality. New harness/baseline fingerprints require fresh genuine qualification grants and current monotonic floors.
- Use actual current Windows/WSL/profile/UID/boot/ext4 binding; no old handles across reboot or WSL restart.

**Postconditions:**
- Ordered lifecycle: verify -> acquire live owner -> protect/verify view -> serial cases -> exact native/service closure -> post-run genuine verification -> export complete pre-disposal evidence/read-back -> quarantine/dispose original fixture -> export disposal evidence/read-back -> release/reap owner -> final result.
- Case-result evidence before disposal explicitly says fixture disposition pending/retained, never deletion-confirmed. Export acknowledgement binds its exact bytes and run identity; final owner exit is observed by the outer controller.
- A missing export/closure/prerequisite leaves phase unavailable and retained fixture data. Separate S1 approval-order block remains outside this defect.

### 3.3 `runWslNativeOperation`

```typescript
runWslNativeOperation(definition: NativeCaseDefinition, context: ProtectedNativeCaseContext): Promise<NativeCaseObservationV2>
```

**Parameters:**
- `definition: NativeCaseDefinition` — An exact correlated case from the admitted deterministic plan, with no arbitrary operation or command.
- `context: ProtectedNativeCaseContext` — Read-only candidate/runtime/harness view and writable owned noexec ext4 data fixture, declared baseline, live image observer and isolated credential session.

**Returns:** `Promise<NativeCaseObservationV2>` — Existing operation observations plus explicit credential create/read/update/read/delete/absent outcomes and declared native-image identities; contains no secret values.

**Errors:**
- `native-case-failed` when An operation assertion, image/closure check or credential cleanup fails.

**Preconditions:**
- Every candidate addon, shared library and helper is resolved inside the protected complete view; system dependencies and fixed Python/D-Bus/Secret Service tools/assets come from the measured declared baseline in that view.
- The view exposes no original candidate path or ambient user search path. No NODE_OPTIONS/NODE_PATH/LD_* inheritance, user keychain, host D-Bus or cloud CLI sessions.
- Credential service/account starts absent inside the same retained private session; cleanup obligation starts before the first mutating attempt.

**Postconditions:**
- Credential case uses two distinct synthetic values for the same service/account, verifies each read and update replacement, deletes and confirms absence; best-effort cleanup on any failure cannot turn an incomplete sequence into pass.
- No raw secret, reversible secret encoding or secret-derived hash is returned/logged.
- Read-only view protects code before constructors/helpers execute; mapped-image checks are additional accounting and cannot justify executing from mutable source paths.

## 4. Data model changes

### 4.1 `ProtectedExecutionView` — new

Proposed qualification-only in-memory capability, owned exactly once by the live run owner; not a grant or persistent installation. A fixed trusted root supervisor creates a private mount namespace and fresh independent inode copies under root-owned non-writable ancestors on the qualified ext4 filesystem; the backing copies have no user-writable mode/ACL, hardlink or open-writer alias. It exposes a recursively read-only closed root containing candidate JavaScript/native/build bytes, official Node runtime and frozen harness, plus a fully declared measured platform baseline (ELF loader/dependency closure, Python interpreter/stdlib, D-Bus and Secret Service tools and required assets). No bind of the full ambient host root. Root prepares only verified data and fixed helpers, never executes candidate/native application code as root. Case children enter the closed view, then drop supplementary groups, all capabilities and elevated UID/GID to the enrolled identity, set no_new_privs, close host-root/mount/control descriptors and run only the fixed case owner. The mount namespace is owned by the initial privileged user namespace; cases cannot remount it. Proc is scoped to owned children so proc root/fd paths cannot escape to a host process root. Writable fixture mounts retain actual original ext4 identity but are noexec/nosuid/nodev; the case API cannot turn fixture files into native executable input. JIT/anonymous runtime code is distinguished from file-backed ELF identity; this is not a sandbox for malicious admitted code or a defense against a compromised kernel/root/trusted controller. Missing privileges/namespaces/mount features/baseline closure is unavailable, with no chmod-only or plain bind-of-source fallback. Root-owned protection is limited to the private view/quarantine, never existing enrollment or product directories.

**Call sites:**
- `scripts/wsl-native-owner.mjs`
- `scripts/__tests__/fixtures/wsl-native-case-owner.py`
- `scripts/__tests__/fixtures/wsl-native-case-worker.mjs`

### 4.2 `ExecutionCorrespondenceManifest` — new

Owned by the protected view; one stable manifest per view, many file/image entries. Each entry records canonical logical source path, original admitted size/digest/mode/link topology, copied byte digest, protected-view relative path, projected safe access mode, and held device/inode/mount identity. Copy source through pinned parents; verify the protected copy after all writers are closed and its read-only state established. Comparing hashes of the immutable copy against the admitted logical manifest prevents copy-time races; no original file FD is execution material. Reject extra/missing bytes or links escaping the closed root. Projection metadata and location differ from admitted source and are recorded explicitly; do not rehash relocated absolute paths as if they were the original inventory or issue a substitute grant. Candidate subject schema/function remains unchanged. Baseline manifest and view policy join revised frozen harness bytes in harnessFingerprint for a fresh genuine grant. Derive allowed mapped-image identities from these protected objects, including declared system DSOs, not suffix/path regex alone; reject unclassified/deleted images and writable executable file mappings. Keep view dependencies loaded only from the closed protected root. Sample worker plus short-lived helper/library children at loader-aware synchronization boundaries before exit, retaining exact observations per actor; a final Node-only maps dump is insufficient. The protected closed root prevents an undeclared file from being loaded; observations enforce accounting rather than supply the sole preventive check.

**Call sites:**
- `scripts/wsl-native-inventory.mjs`
- `scripts/wsl-native-suite.mjs`
- `scripts/wsl-native-owner.mjs`
- `scripts/__tests__/fixtures/wsl-native-case-worker.mjs`
- `scripts/__tests__/fixtures/wsl-native-case-owner.py`

### 4.3 `LiveNativeRunScope` — invariant-change

Existing private scope gains one privileged supervisor peer/handle, original namespace and run parent/run FDs, original dev/inode/mount/UUID/UID/context, protected view capability and terminal-state guard. Ownership is one scope -> one original run and one view -> many serial cases; no transfer through JSON. Keep WslEnrollmentFiles and current-user/context checks in the enrolled non-root owner, consume its parent-relative traversal pattern without changing its product authorization policy. Kernel-transferred/retained handles and bound control peers carry authority to the fixed supervisor; serialized tuple fields only correlate evidence. States: admitted, view-ready, cases-active, actors-closed, evidence-exported, disposal-active, disposed-or-retained, settled. Terminal/refused scopes cannot reopen or authorize another directory. close on failure releases handles only after reporting retained/partial state; no restart scavenger uses historical receipts.

**Call sites:**
- `scripts/wsl-native-owner.mjs`
- `scripts/wsl-native-suite.mjs`
- `src/shared/wsl-enrollment-files.ts`

### 4.4 `FixtureDisposalTransition` — new

One optional disposal transition per live scope, after all native/service descendants are kernel-proven closed, final authority/context recheck and durable pre-disposal evidence acknowledgement. Walk only retained-parent-relative handles with nofollow/no-cross-device constraints; compare original run FD identity, not two views of a newly opened pathname. The supervisor owns a root-only quarantine directory on the same admitted ext4 filesystem, created with its own retained parent/FD, never by changing existing namespace permissions. Atomically move the single run entry from its retained original parent into that protected quarantine without replacing another entry, then open and compare the moved object to the ORIGINAL retained run FD before any recursive erase. Source-entry swap may move the wrong object, but mismatch must cause no recursive deletion; retain it intact for explicit recovery and report its changed location. Do not blindly restore/overwrite a possibly replaced source entry. Once the exact original root is protected in quarantine, block non-root namespace mutations, retain all traversal FDs, refuse unexpected mounts/links/hardlink topology and perform bounded relative deletion confined to this owned root. On original-ancestor/context drift refuse; any partial progress is explicit and never deletionConfirmed=true. Unrelated sibling trees are never traversed/deleted. Dispose only fixture data: snapshot teardown and protected quarantine bookkeeping have their own live owner handles. Root privilege never creates generic deletion authority.

**Call sites:**
- `scripts/wsl-native-owner.mjs`
- `scripts/wsl-native-suite.mjs`
- `scripts/__tests__/fixtures/wsl-native-suite-entry.mjs`

### 4.5 `EvidenceExportAcknowledgement` — new

One scope -> exactly one pre-disposal immutable case-evidence export and zero/one terminal disposal-evidence export; the trusted controller reads, durably writes and reads back exact bounded bytes, binding run id, source/grant/harness/view digests and evidence SHA256. A callback/channel response is accepted only for the current kernel-bound live peer and pending export; copied JSON with matching strings cannot reopen the owner. Pre-disposal export includes complete case matrix, logs, inventory/correspondence, credential stage booleans and actor closure, while reporting disposal pending. After deletion/refusal export the terminal receipt, then close the protected view and reap the privileged supervisor; the outer controller records its actual exit separately. Final success requires both required acknowledgements, all case passes, verified disposal and exact owner closure. If export fails, retain fixture data or report already-performed partial state accurately.

**Call sites:**
- `scripts/wsl-native-suite.mjs`
- `scripts/wsl-native-owner.mjs`
- `scripts/__tests__/fixtures/wsl-native-suite-entry.mjs`

### 4.6 `NativeCaseObservationV2` — field-add

Version private evidence to distinguish corrected guarantees from historical observations. Record credential stages created/readCreated/updated/readUpdated/deleted/absent, image identities per owned actor, and structured refusal/retention without secret bytes. A new credential result string must explicitly represent verified overwrite and deletion. Old v1 results and frozen harnesses remain historical readable evidence, never accepted as proof of v2 invariants; add new v2 evidence assertions instead of rewriting old source hash fixtures.

**Call sites:**
- `scripts/wsl-native-operations.mjs`
- `scripts/wsl-native-suite.mjs`
- `scripts/__tests__/wsl-native-cases.test.ts`

## 5. Diagrams

- [ER model](./er-model.html)
- [Sequence diagram](./sequence-diagram.html)

## 6. Error paths

**Error cases**

- **Privileged setup, closed view, declared baseline or namespace features unavailable** (recoverable)
  - Detection: Fixed supervisor checks initial-user-namespace ownership, mount flags/propagation, complete baseline manifest, protected ancestors/ACLs, free space and non-root drop before any case starts; an actual attempted writer cannot alter protected material.
  - Response: Return unavailable before executing candidate code. No source bind, chmod-only, user-namespace-only or unprotected fallback; do not change VM-wide security/filesystem policy.
  - User impact: Qualification is blocked with an exact prerequisite; product daemon admission stays unchanged.
- **Copy-time replacement, in-place write or stale write descriptor** (recoverable)
  - Detection: Hash the independent protected copy after all writers close and read-only protection is established, then compare exact logical file set/digests and source metadata correspondence against the admitted record. Verify no original-inode hardlinks, unknown ACLs or write handles are passed to cases.
  - Response: Reject and close only this owned view; keep fixture/evidence disposition explicit. Never execute bytes from the original inode or accept a restore-before-posthash as proof.
  - User impact: Run fails safely and needs a fresh source/view/grant as applicable.
- **Namespace escape, ambient original source path or undeclared native image** (terminal)
  - Detection: Check the closed root's exact allowed filesystem set, descriptor allowlist, scoped proc, non-root credentials/capabilities and view-local fixture mount IDs; correlate file-backed mappings per actor with protected dev/inode/digest identities and declared baseline at loader-aware boundaries.
  - Response: Abort/reap owned actors and mark unavailable; never permit a passing result merely because final pathname hashes match. Writable data mounts are noexec/nosuid/nodev.
  - User impact: No valid qualification evidence is produced for an unclassified image or incomplete observation.
- **External subtree transplant or host descriptor gives disposal access to unrelated data** (terminal)
  - Detection: Create each NEW original run under a fresh root-only private parent within the admitted stateRoot on the same ext4 filesystem; never change an existing parent. The privileged owner retains host-parent/run FDs, while cases see only a separate noexec data bind and namespace-local FDs. Validate that original host ancestry is inaccessible to the enrolled UID, original parent mutations cannot be performed by it, and external rename/hardlink attempts across the case mount boundary fail. Root helper traverses the private part; non-root WslEnrollmentFiles continues to validate the original enrolled stateRoot, without changing that shared class's access policy.
  - Response: Refuse before cases if isolation cannot be proven. After closure, detach the case view, protect the original run top-down through retained parents before traversal, and reject unexpected entries/mounts/link topology. No host-root/control FD reaches a case, including via proc.
  - User impact: Native data still uses the original qualified ext4 device/UUID; no unrelated sibling data is admitted to disposal through a replaced path.
- **Original namespace/ancestor/run entry changes or source entry is substituted at quarantine handoff** (recoverable)
  - Detection: Recheck retained parent-relative bindings and current context against original tuples; after atomic no-replace handoff compare the quarantined object with the ORIGINAL retained run FD before any erase. Namespace-local mount IDs are distinguished from the original ext4 binding, never substituted into it.
  - Response: No recursive deletion on mismatch. Keep any wrong object intact in protected quarantine; report its location and explicit recovery requirement. Do not blindly restore over a different source entry.
  - User impact: Qualification fails; data remains intact but a raced object may need controlled relocation during recovery.
- **Evidence exporter dies, acknowledges wrong bytes or replayed run** (recoverable)
  - Detection: Bound live peer, pending stage, nonce, exact byte length/digest and durable host read-back disagree, time out or channel closes.
  - Response: Before disposal retain all fixture data; after a started transition report exact partial/actual disposition. A receipt or digest alone cannot create a new live scope.
  - User impact: No complete pass until required exports are verified.
- **Credential write/update partially persists then rejects, read fails, delete fails or service exits** (recoverable)
  - Detection: Start cleanup obligation before any mutating call; require distinct values and stage-correlated reads on the same private bus/service. On all failure paths attempt delete and absence verification while service remains valid, and observe exact service/child closure.
  - Response: Case fails even if cleanup later succeeds. Report cleanup unconfirmed if absence/session cannot be verified; never log secret bytes or hashes. Reap only retained actors and preserve private fixtures/evidence for inspection.
  - User impact: No false CRUD or cleanup success; user credentials are never contacted.
- **Native descendant/service remains or supervisor dies** (recoverable)
  - Detection: Retained pidfd/wait/subreaper evidence fails to reach kernel ECHILD, a deadline expires, or the live owner control channel/identity ends unexpectedly.
  - Response: No disposal authorization or passed result. Stop/reap only known direct/adopted actors; retain run data and report closure unavailable. A new controller cannot resume disposal from JSON.
  - User impact: Qualification must be rerun after explicit recovery.
- **Disk, descriptor, copy, export or deletion budget exceeded** (recoverable)
  - Detection: Bound logical entry count/bytes and measured reserve, bounded messages/logs, supervisor deadline and descriptor accounting fail; partial deletion progress is retained.
  - Response: Fail closed, return structured stage/disposition and preserve unrelated data. Never broaden paths or perform a force/unbounded cleanup.
  - User impact: Clear capacity/unavailable result; no inferred success.
- **Grant/context/floor/source drift between cases or before disposal** (recoverable)
  - Detection: Existing WslAdmissionVerifier and current enrolled scope checks fail; source subject and revised harness fingerprint no longer match current authentic authority.
  - Response: Stop cases and refuse new effects/disposal, retain fixtures and close proven-owned resources. Do not reset floors or reuse old boot/profile observations.
  - User impact: Needs a current genuine qualification grant and exact candidate after context stabilizes.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A source addon is replaced or modified after the independent protected view was admitted | Protected bytes and actual loaded identity remain the admitted material; the source mutation cannot supply alternate executed bytes. If source re-verification detects drift, final status is unavailable; a protected-view case may otherwise observe the admitted initializer. |
| Internal candidate symlinks, hardlinks and ORIGIN-relative dependencies | Preserve logical topology within the independent protected tree; record projected access metadata separately. Reject escapes/unknown aliases and preserve normal dependency resolution. Never hardlink source into the view. |
| A declared system dependency is shared by Python, Node and a short-lived helper | The same measured baseline identity may be referenced by many actor observations; every actor's actual dependency image must be accounted for before exit. |
| A foreign or old-ABI artifact was intentionally classified non-runtime or expected-refusal | Retain deterministic case-plan classification and exact expected refusal; do not turn new unknown bytes or missing required cases into a skip/pass. |
| Original protected parent is renamed as a whole by a writer of a higher enrolled ancestor | Held handles still identify the original objects; binding checks mark the run unavailable. Never follow the new ancestor to another run. All view/quarantine operations remain confined to original capabilities. |
| Repeated close, repeated acknowledgement or a historical v1 result | Terminal state is idempotent observation only, with no repeated disposal effects; wrong-stage/replayed acknowledgements refuse. Historical v1 remains readable but cannot prove corrected v2 guarantees. |

**Invariants to preserve**

- Genuine role/context/subject verification precedes native fixture effects; source/managed and installer/qualification/production authority remain separated. [[c3]]
- Execution subject binds stable code/runtime/dependency bytes and excludes run IDs, logs and receipts; correspondence evidence must not become a substitute grant. [[c3]]
- Serial required cases and complete plan accounting remain mandatory; qualification:false is not public support or S8 evidence. [[c3]]
- Existing WslEnrollmentFiles current-user/ext4/ancestor pinning policy is consumed unchanged at the enrolled stateRoot; private privileged subtree handling belongs to the new qualification owner only. [[c6]]
- Native/service processes retain pidfds and subreaper/wait evidence; actor closure and the lifetime of disposal authority remain distinct. [[c7]]
- Historical frozen harness/source hashes and evidence remain immutable history, while corrected guarantees require fresh-source evidence. [[c8]]

## 7. Test strategy

**Test framework:** `Existing node:test and node:assert/strict TypeScript suites discovered in scripts/__tests__/wsl-native-cases.test.ts and wsl-native-inventory.test.ts, driven through the repository-owned test coordinator; fixed Python/C/Node native fixtures and actual Windows/WSL qualification for privileged guarantees. No tests executed during design.`

**Test levels**

- **contract** — Extend existing genuine-authority, subject and case-accounting tests for corrected evidence versions and live-owner ordering; mocks establish only orchestration, never native immutability/closure.
  - Subjects: `Existing wsl-native-cases.test.ts genuine qualification checks and full required plan accounting`, `Versioned evidence: no v1 result upgrades, replayed/mismatched exports refuse, owner close/disposal sequence is once-only`, `Source subject unchanged; revised real harness fingerprint and floors required`
  - Fixtures: `Existing signed test vectors and floor fixture`, `Bound test-only owner/export observations clearly marked non-native`
- **integration** — Use the actual protected-view path, worker, addon, shared-library and executable helper primitives in owned disposable scopes with deterministic filesystem barriers. Reuse the retained local race evidence only as a regression specification, not as a replacement for corrected code tests.
  - Subjects: `Admitted initializer/helper marker is observed and an alternate marker is never produced after forced original-source replace/restore or in-place writes`, `Tampering with the protected view as the enrolled UID fails, including pre-existing write FDs to original source and symlink/hardlink/ancestor aliases`, `Relative dependency/ORIGIN resolution and internal library loads stay inside independently copied immutable material`, `Declared file-image accounting covers Node, Python and short-lived helper/shared-library children before they exit, including transient load/unload; unobserved descendants and unknown/deleted images refuse`
  - Fixtures: `Tiny harmless original/alternate fixture binaries with observable local markers`, `Synchronization barriers in trusted test composition, never production preload/env or public command injection`, `Real root-owned protected backing copies/read-only namespace and enrolled non-root child; no simulated grant success`
- **integration** — Prove confinement and live ownership through handoff/disposal using only newly created disposable owned roots and unrelated sibling sentinels.
  - Subjects: `Replace each ancestor, namespace or run entry at every protected handoff boundary; compare original held FD identity and preserve unrelated sibling contents`, `Protected original host parent is inaccessible to case UID; cases inherit only namespace-local fixture FDs; cross-mount rename/hardlink transplant and proc/FD escape attempts cannot import an outside sibling`, `Quarantine no-replace collision, source-entry swap, foreign mount, links, hardlink anomaly and original-context drift refuse before recursive erase`, `Exporter loss before acknowledgement preserves fixtures; exact acknowledgement proceeds; wrong run/bytes/stage/replay and controller restart cannot authorize deletion`, `Failure during disposal records partial progress, preserves unrelated data and never returns deletionConfirmed=true`
  - Fixtures: `Private original run plus separate sibling tree with sentinel contents`, `Owned fault schedule at directory open, handoff, verification and deletion boundaries`, `Real kernel-pinned parent/run handles, live controller and read-back exporter`
- **integration** — Verify actual credential overwrite and cleanup with the existing isolated service ownership pattern, plus meaningful failure sequencing tests.
  - Subjects: `Actual keytar/Secret Service absent -> create A -> read A -> update same account to distinct B -> read B -> delete -> absent on the same private session`, `Failures before/after each mutating stage, including a write that persists then rejects, trigger cleanup obligation and cannot pass`, `Update/delete/readback/service death yields accurate unconfirmed cleanup and kernel-proven closure or an unavailable result`, `Outputs and logs contain no generated secret, encoded value or secret-derived hash`
  - Fixtures: `Real private D-Bus and gnome-keyring service, private HOME/XDG paths`, `Small deterministic SDK fault fixture only for failure-path sequencing; actual CRUD success always requires native service`
- **live** — Qualify the corrected exact source through the actual Windows controller and selected WSL distro; missing privileged prerequisites or mandatory native cases block acceptance rather than skip.
  - Subjects: `Actual privileged fixed setup/namespace readiness, non-root cases and original ext4 fixture device/UUID with separately recorded view mount IDs`, `Fresh cold official Node 22.22.1/npm/headers build, full candidate/dependency/native inventory and genuine current signed installer/qualification authority`, `Complete current native case plan, including addons, shared libraries, all fixed helper execution and real credential update`, `Actual per-descendant executable-image observation; use an owned fixed Linux-x64 supervisor synchronized at exec/file-backed executable mapping/unmap/exit events and tracking all threads/children, not a final Node-only maps sample. Observer starts before application entry, records mapping identities from held objects, distinguishes Node anonymous JIT mappings, and refuses unknown/untraced mapping mechanisms. No generic attach-by-PID route; only spawned owned cases. Protected closed view is the preventive execution boundary while this observer supplies complete accounting.`, `Durable full pre-disposal evidence export, original-run disposal, terminal export, protected-view teardown and actual outer-controller wait/reap evidence`
  - Fixtures: `New frozen corrected harness + baseline manifests and fresh genuine grant/harness fingerprint`, `Existing explicit Windows/WSL selection and enrolled scope; no direct Windows filesystem simulation`, `Owned bounded controller/supervisor logs and retained evidence under new source/revision identity`
- **smoke** — Run proportional Linux/macOS compatibility and source-build validation without assigning them WSL-only guarantees.
  - Subjects: `Build/typecheck and affected existing inventory/plan/admission tests on Linux`, `Source/build compatibility on macOS for shared script import/packaging paths; root WSL view/disposal has no Darwin fallback`, `Preserve shipped model-definition validator regression behavior and daemon/client IPC payloads`, `Inspect generated ownership diagram/source and required ordered-flow documentation against actual lifecycle changes`
  - Fixtures: `Existing coordinator and source-build fixtures`, `Actual macOS VM where needed; record exact commands/outcomes and unavailable evidence`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Immutable native identity integration: forced source replacement/restore, pre-existing writer/in-place mutation and protected-view tamper on real addon/shared-library/helper paths; admitted marker only.`, `Live exact-source full matrix with complete per-actor file-image accounting and closed protected view.` |
| `ac2` | `Retained original namespace/run identity and every ancestor/handoff substitution schedule; unrelated siblings preserved.`, `Protected-host-parent, cross-mount import refusal and no outside host descriptor leakage; actual export/disposal/owner lifetime.` |
| `ac3` | `Real isolated same-account A-to-B update/readback/delete/absence test.`, `Persist-then-reject update and each failure cleanup/session-death path, with no false pass or leaked secret.` |
| `ac4` | `Genuine admission/subject/role/floor tests and revised real harness grants before effects.`, `No generic privileged command/deletion/attach-by-PID route; non-root case identity/capability/proc/descriptor checks.` |
| `ac5` | `Fresh corrected-source Windows/WSL cold build and complete mandatory native matrix with no skipped required case.`, `New evidence/inventory/source binding, durable pre-disposal export, terminal disposition and all owner closures; preserve v1 historical proof unmodified.` |
| `ac6` | `Linux/macOS applicable build/compatibility and existing source validator regression checks.`, `Generated ownership source/diagram consistency and ordered-flow inspection; no claims for unavailable native or rendering evidence.` |

## 8. Migration

**State before:** s1 analyzer bundles locate the existing suite/owner/operation/worker/actor fixtures, inventory and shared admission/filesystem contracts. Direct source inspection plus the retained critical review show mutable-path native loading, release of ownership before separate private disposal and a one-value credential test. The historical native run is v1 evidence; no corrected immutable-view or live-disposal guarantee has been built or approved.

**State after:** Versioned private qualification requires a protected complete read-only execution view, a retained original-run capability through durable export/disposal, actual isolated credential update, complete actor image/closure evidence and a fresh exact-source Windows/WSL build/native run. All application cases stay non-root. The fixed privileged setup remains ephemeral and qualification-only; no public route, product installation/activation, S8 receipt, filesystem policy change or public WSL enablement is introduced.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. After LLD and plan approval, register bounded build tasks under this ISSUE and preserve the old self-review, grants, frozen harnesses, inventories and lifecycle history unchanged. Establish the fixed root-helper trust/bootstrap and current VM prerequisite checks before native acceptance work. — ↩ rollbackable
2. Introduce versioned evidence and trusted live-owner composition with the closed view, source-to-copy correspondence and declared baseline. Retain enrolled stateRoot checks in the normal owner; a new root-only private run parent and quarantine belong solely to this run and never change existing directory permissions. Implement actual credential overwrite and failure cleanup. — ↩ rollbackable
3. Extend current regression/coordinator suites for forced filesystem races, outside-data preservation, actual image observation, export ordering and cleanup. Adapt historical proof tests to verify their retained frozen source/bytes rather than require historical hashes to equal changed working source; preserve all original evidence digests/signatures and mark historical claims insufficient for v2. — ↩ rollbackable
4. Freeze the corrected harness, baseline policy and manifests, build the exact new source cold in owned ext4 WSL work, observe current Windows/WSL profile and issue fresh genuine authority using existing monotonic floors. A prerequisite failure blocks rather than downgrades the mechanism; do not install persistent privilege rules or alter global VM policy. — ↩ rollbackable
5. Execute the complete mandatory native matrix with normal-user cases, privileged owned image/view supervision and bounded process ownership. Export/read back complete pre-disposal evidence before the one live disposal transition, then export the actual terminal receipt and close/reap all owners. Disposal of verified synthetic fixtures is irreversible; retain unrelated data on refusal. — ✕ non-rollbackable
6. Retain new v2 evidence with exact source/inventory/grant/harness/view identities and actual test/build outcomes, perform applicable Linux/macOS compatibility checks, validate the tracked BUILD and obtain its separate human approval. S1/T17 can consume only this new evidence; its existing approval-order block remains separately unresolved. — ↩ rollbackable

**Backward compat:** No public IPC, VS Code/JetBrains payload, product storage schema, admission authority schema or installed daemon behavior changes. Private qualification owner/evidence consumers migrate together to v2. Old v1 results remain readable history and cannot authorize disposal or establish v2 guarantees. Existing unowned/closed historical fixtures are retained for explicit recovery; this implementation never acquires cleanup authority over them from a path or receipt.

## 9. Alternatives considered

### 9.1 a1: Protected execution snapshot and retained run owner — **CHOSEN**

Use one qualification-only live supervisor to protect an exact-byte execution copy and retain original fixture identity until export and disposal finish.

The authenticated qualification composition acquires one nonserializable run owner. A fixed, ephemeral, trusted privileged setup protects a fresh inode copy of all candidate/runtime/harness material under root-owned ancestors on the qualified ext4 filesystem and exposes a read-only execution view; cases and application code remain the enrolled non-root user. Stable logical file identities link copied bytes to the genuine admitted subject; view metadata is a separate observation, never a replacement grant. The same live run owner retains original namespace/run handles across actor closure, evidence export and safe disposal, refusing substitution. Credential coverage performs two distinct writes to one synthetic account. Existing admission, inventory, process supervision and descriptor traversal remain consumed contracts.

### 9.2 a2: Per-image sealed descriptors and loader mediation

Represent each executable image as a sealed file descriptor and mediate every loader and child-exec path.

Keep an immutable descriptor set plus a dependency graph in the live owner, and require every addon, transitive shared-library load and helper execution to resolve only through that set. Retain original fixture handles and export/disposal ownership as in the required lifetime, and add actual credential update. This is a distinct image-oriented contract, not a suggestion that merely opening a descriptor makes its original inode immutable.

**Rejected because:** Useful file-content primitive, but incomplete mediation would reproduce the same class of misleading qualification. Completing that contract is larger and more loader-specific than a protected execution tree.

### 9.3 a3: Verity-backed protected execution tree

Require filesystem verity for every copied executable file plus protected topology and a retained run owner.

Use filesystem-backed immutable verified files in a separately protected logical candidate/runtime/harness tree, consume genuine admission unchanged, and retain original fixture authority through export/disposal. Verity protects file content, while directory topology still requires independent protection against replacement. All cases stay non-root; credential update and fresh qualification remain required.

**Rejected because:** Sound only with independent protected topology and supported verity. It adds a platform prerequisite without removing the need for live ownership and a closed view.

## 10. References

- **[[c1]]** `prior-artifact` `docs/standalone/correct-wsl-native-qualification-ownership-coverage-E20261212fe2cd0ab/ISSUE.md`
- **[[c2]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T17-CRITICAL-SELF-REVIEW.md`
- **[[c3]]** `code` `scripts/wsl-native-suite.mjs`
- **[[c4]]** `code` `scripts/wsl-native-owner.mjs`
- **[[c5]]** `code` `scripts/wsl-native-operations.mjs`
- **[[c6]]** `code` `src/shared/wsl-enrollment-files.ts`
- **[[c7]]** `code` `scripts/__tests__/fixtures/wsl-native-case-owner.py`
- **[[c8]]** `code` `scripts/__tests__/wsl-native-cases.test.ts`
- **[[c9]]** `code` `scripts/wsl-native-inventory.mjs`
- **[[c10]]** `code` `scripts/__tests__/fixtures/wsl-native-case-worker.mjs`
- **[[c11]]** `doc` `https://docs.kernel.org/filesystems/fsverity.html`
- **[[c12]]** `doc` `https://man7.org/linux/man-pages/man2/memfd_create.2.html`
- **[[c13]]** `doc` `https://www.man7.org/linux/man-pages/man2/mount.2.html`
- **[[c14]]** `doc` `https://man7.org/linux/man-pages/man2/rename.2.html`
- **[[c15]]** `doc` `https://man7.org/linux/man-pages/man7/mount_namespaces.7.html`
- **[[c16]]** `step-output` `s1.analyzeBundles[0] — fresh qualification API/ownership/test analysis with explicit incomplete graph coverage`
- **[[c17]]** `step-output` `s4 — proposed protected-view/live-owner contract; s5 — failure boundary refinements`
- **[[c18]]** `step-output` `s6 — proposed proving tests and derived ac1-ac6 requirement mapping; no tests executed during design`
- **[[c19]]** `step-output` `s2 and s3 — contract alternatives and explicit unknown native prerequisite readiness`
- **[[c20]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/LLD.md`
