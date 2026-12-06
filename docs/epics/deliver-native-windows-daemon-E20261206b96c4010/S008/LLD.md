<!-- insrc:artifact LLD-b96c401021db48d8-s8 -->

# LLD: STORY-b96c401021db48d8-s8 — Qualify Windows delivery in WSL and reconcile the cleanup handoff

## Summary

**Epic:** `deliver-native-windows-daemon`
**HLD base run:** `wf-1796558545119-j0ohty`
**HLD effective hash:** `5a34b3c69ee4...`

S8 qualifies the actual packaged Windows/WSL candidate and publishes a separate exact delivery receipt after native proof and current human BUILD approvals. Workflow completion alone is not delivered support. External production activation preserves measured bytes, and cleanup remains independently blocked pending governed reconciliation and qualification.

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Data model changes](#3-data-model-changes)
4. [Diagrams](#4-diagrams)
5. [Interaction with shared contracts](#5-interaction-with-shared-contracts)
6. [Error paths](#6-error-paths)
7. [Test strategy](#7-test-strategy)
8. [Alternatives considered](#8-alternatives-considered)
9. [References](#9-references)

## 1. HLD context

> See **HLD-b96c401021db48d8** § 2. Framework summary

**Rollout phase:** E — publish delivery then activate
**Owns:** `sc7` (Qualified delivery and cleanup-contract handoff)
**Consumes:** `sc1` (WSL environment and installation binding), `sc2` (Runtime, release provenance and qualification identity), `sc3` (Linux actor and operation lifetime), `sc4` (Host gateway and local IPC session), `sc5` (Repository identity and client path translation), `sc6` (Installation control and durable outcome)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: WSL availability and exact native-profile inventory, Windows per-user enrollment/probe details, Linux runtime/native-load/build qualification and private binding storage. It defines cross-cutting environment/evidence identities used by every later Story; it does not create daemon RPC or installation transaction ownership. Own separate selection/enrollment snapshots and idempotent private anchor reservation before payload install; exact immutable subject/policy and distinct installer/qualification/activation signature codecs/verifiers. Enrollment/runtime/probe internals remain private; no S3 dependency or full controller implementation. — owns `sc1`, `sc2`
- `s2`: Kernel capability and boot/incarnation verification, Linux supervisor/subreaper behavior, gateway-versus-daemon handle distinctions and drain evidence. Its process implementation stays private; downstream code sees retained lifetime references and explicit unresolved outcomes. Own request/transaction/installation scope capabilities, persistent ownership COMMIT/receipt and interrupted handoff reconciliation. Signal/supervisor implementation remains private; S5 chooses intent/selection and transaction ordering. — owns `sc3`
- `s3`: Windows argv launch and WSL bootstrap/Unix gateway internals, control framing, peer verification and RPC/MCP/terminal transport modes. Public session semantics are shared; no client implementation or storage access belongs here. Own exact open/admit/channel/close port, mode-state admission table, shared failure/cause registry, terminal/control byte framing and generated Node/JVM vectors. S5 composes its logical command codec/handler onto S3 framing after that Story lands; S3 never imports the later S5 schema/implementation; no live daemon prerequisite on fixed control admission. — owns `sc4`
- `s4`: Canonical repository/locator verification and the full backend/provider/credential/watcher/tool workload suite on the WSL filesystem. Mapping implementations and per-tool compatibility adapters are private; consumers use the canonical location and capability reports. Qualify guarded actual backend/provider paths under isolated candidate authority, retain canonical paths and cleanup refusal; fixtures do not redefine admission or release authorization. — owns `sc5`
- `s5`: Authenticated source/managed installer routing, transactional activation/update/rollback/recovery, Windows-facing setup wrappers and exact durable outcome decoding. The Linux journal implementation remains private and host clients cannot become a second release authority. Own authoritative status/inspect-operation producer, operation-id ledger/tombstones, exact input digest and source/managed transaction integration including commit-before-success. New Linux managed activation and WSL promotion adapter are explicit delivery work; operation ledger internals and signing/release invocation remain private. — owns `sc6`
- `s6`: Terminal/MCP packaging and registration plus VS Code Windows/remote-host integration, context selection, file-link mapping and native user-flow evidence. It implements shared contracts and cannot own a shared transport contract needed by the independent JetBrains branch. Implement shared factory/codecs/status/query/error semantics in terminal/MCP/VS Code host adapters; explicit enrollment/setup consent, truthful delivery state and no mutation replay. No independent transport/status schema or daemon runtime on ambient Windows Node.
- `s7`: JVM process/stream adapter and packaged JetBrains discovery/control/settings/reconnect implementation. It consumes the same profile, location and transport contracts without introducing a client-owned store or release selector. Implement the same wire/status/query/error and lifetime contract in JVM/packaged assets, with off-EDT disposal and context-scoped single flight. No independent schema, release selector or unknown-absence fallback.

## 2. Contract details

**Surface level:** internal-shared

### 2.1 `WslDeliveryHandoffV1`

```typescript
interface WslDeliveryHandoffV1 {
 readonly version: 1;
 readonly epicHash: string;
 readonly sourceCommits: readonly string[];
 readonly deploymentProfile: string;
 readonly evidenceReferences: readonly string[];
 readonly lifecycleQualified: boolean;
 readonly ipcQualified: boolean;
 readonly packagingQualified: boolean;
 readonly cleanupContractState: 'requires-governed-revision' | 'revised-and-approved';
 readonly cleanupArtifactReferences: readonly string[];
 readonly destructiveCleanupQualified: false;
}
```

**Returns:** `WslDeliveryHandoffV1` — Exact HLD r4 sc7 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

**Errors:**
- `upgrade-required` when Strict codec or required capability/version validation refuses before affected dispatch.
- `wrong-context` when Independent live selection/binding/UID/boot observation differs; no default-context fallback.
- `unqualified` when The requested admission role lacks authenticated matching runtime/artifact/grant or safe storage.

**Preconditions:**
- Apply the approved HLD r4 role/mode/state admission rule; installer or selection bootstrap is distinct from application execution and needs no live daemon.
- For enrolled work require current exact binding; a pre-enrollment bootstrap instead retains verified selection/UID/boot and cannot open stores.
- Prerequisite Story designs are not implemented capabilities; native baseline and relevant proving cases remain later build gates.

**Postconditions:**
- Preserve exact shared fields/versions and ownership; never invent a client-owned schema.
- Unknown, unavailable or possibly-written state cannot become absent, running success, replay permission or public qualification.

### 2.2 `WslDeliveryReceiptV1`

```typescript
interface WslDeliveryReceiptV1 {
 readonly version: 1;
 readonly domain: 'wsl-delivery-v1';
 readonly deliveryId: string;
 readonly artifactFingerprint: string;
 readonly environmentFingerprint: string;
 readonly requiredCaseSetDigest: string;
 readonly evidenceIndexDigest: string;
 readonly buildApprovalSnapshotDigest: string;
 readonly handoffDigest: string;
 readonly state: 'published';
}
```

**Returns:** `WslDeliveryReceiptV1` — Exact HLD r4 sc7 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

**Errors:**
- `upgrade-required` when Strict codec or required capability/version validation refuses before affected dispatch.
- `wrong-context` when Independent live selection/binding/UID/boot observation differs; no default-context fallback.
- `unqualified` when The requested admission role lacks authenticated matching runtime/artifact/grant or safe storage.

**Preconditions:**
- Apply the approved HLD r4 role/mode/state admission rule; installer or selection bootstrap is distinct from application execution and needs no live daemon.
- For enrolled work require current exact binding; a pre-enrollment bootstrap instead retains verified selection/UID/boot and cannot open stores.
- Prerequisite Story designs are not implemented capabilities; native baseline and relevant proving cases remain later build gates.

**Postconditions:**
- Preserve exact shared fields/versions and ownership; never invent a client-owned schema.
- Unknown, unavailable or possibly-written state cannot become absent, running success, replay permission or public qualification.

### 2.3 `WslDeliveryStatusV1`

```typescript
type WslDeliveryStatusV1 =
 | { readonly state: 'preview' | 'pending-approvals' | 'finalizing' | 'recovery-required'; readonly deliveryId: string; readonly subjectDigest: string }
 | { readonly state: 'published'; readonly receipt: WslDeliveryReceiptV1 };
```

**Returns:** `WslDeliveryStatusV1` — Exact HLD r4 sc7 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

**Errors:**
- `upgrade-required` when Strict codec or required capability/version validation refuses before affected dispatch.
- `wrong-context` when Independent live selection/binding/UID/boot observation differs; no default-context fallback.
- `unqualified` when The requested admission role lacks authenticated matching runtime/artifact/grant or safe storage.

**Preconditions:**
- Apply the approved HLD r4 role/mode/state admission rule; installer or selection bootstrap is distinct from application execution and needs no live daemon.
- For enrolled work require current exact binding; a pre-enrollment bootstrap instead retains verified selection/UID/boot and cannot open stores.
- Prerequisite Story designs are not implemented capabilities; native baseline and relevant proving cases remain later build gates.

**Postconditions:**
- Preserve exact shared fields/versions and ownership; never invent a client-owned schema.
- Unknown, unavailable or possibly-written state cannot become absent, running success, replay permission or public qualification.

### 2.4 `inspectWslDelivery`

```typescript
declare function inspectWslDelivery(deliveryId: string): Promise<WslDeliveryStatusV1>;
```

**Parameters:**
- `deliveryId: string` — Exact approved sc7 input; validated by its owning Story before effects.

**Returns:** `Promise<WslDeliveryStatusV1>` — Exact HLD r4 sc7 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

**Errors:**
- `upgrade-required` when Strict codec or required capability/version validation refuses before affected dispatch.
- `wrong-context` when Independent live selection/binding/UID/boot observation differs; no default-context fallback.
- `unqualified` when The requested admission role lacks authenticated matching runtime/artifact/grant or safe storage.

**Preconditions:**
- Apply the approved HLD r4 role/mode/state admission rule; installer or selection bootstrap is distinct from application execution and needs no live daemon.
- For enrolled work require current exact binding; a pre-enrollment bootstrap instead retains verified selection/UID/boot and cannot open stores.
- Prerequisite Story designs are not implemented capabilities; native baseline and relevant proving cases remain later build gates.

**Postconditions:**
- Preserve exact shared fields/versions and ownership; never invent a client-owned schema.
- Unknown, unavailable or possibly-written state cannot become absent, running success, replay permission or public qualification.

### 2.5 `finalizeWslDelivery`

```typescript
declare function finalizeWslDelivery(deliveryId: string): Promise<WslDeliveryStatusV1>;
```

**Parameters:**
- `deliveryId: string` — Exact approved sc7 input; validated by its owning Story before effects.

**Returns:** `Promise<WslDeliveryStatusV1>` — Exact HLD r4 sc7 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

**Errors:**
- `upgrade-required` when Strict codec or required capability/version validation refuses before affected dispatch.
- `wrong-context` when Independent live selection/binding/UID/boot observation differs; no default-context fallback.
- `unqualified` when The requested admission role lacks authenticated matching runtime/artifact/grant or safe storage.

**Preconditions:**
- Apply the approved HLD r4 role/mode/state admission rule; installer or selection bootstrap is distinct from application execution and needs no live daemon.
- For enrolled work require current exact binding; a pre-enrollment bootstrap instead retains verified selection/UID/boot and cannot open stores.
- Prerequisite Story designs are not implemented capabilities; native baseline and relevant proving cases remain later build gates.

**Postconditions:**
- Preserve exact shared fields/versions and ownership; never invent a client-owned schema.
- Unknown, unavailable or possibly-written state cannot become absent, running success, replay permission or public qualification.

## 3. Data model changes

### 3.1 `Exact delivery subject and evidence index` — new

Proposed scripts/qualify-wsl-delivery.mjs orchestrates bounded owned qualification stages and proposed src/shared/wsl-delivery-handoff.ts validates a private immutable index over sc2 evidence. One delivery subject contains exact Windows build/WSL version/kernel/distro/architecture/user/registration/backing/filesystem/capability profile, source commits/trees/lock/build outputs, Node/npm/native/helper inventories, Linux source/bundle artifact and IDE VSIX/ZIP/launcher/schema fingerprints. One subject references many required suite/case records; each case belongs to exactly one subject and producing Story/run. Require exact required-case set with no duplicates or optional relabeling, pass status, readable bounded logs, canonical hashes, expected/observed outcome and confirmed retained-actor/fixture closure. Validate producer trust/qualification/evidence signature roles and existing signing anti-replay floors separately from result data; a signed wrong-subject or unsigned pass/actorsClosed assertion is insufficient. Changed input/output after a run invalidates that record rather than relabeling it. The execution fingerprint includes final IDE/launcher/protocol/build inventory frozen before the full suite. Grants/signatures, per-run evidence, human approval snapshots and delivery ledger/index/handoff/receipt are separately hashed external envelopes, not inputs to their own execution subject. Earlier partial Story evidence is reusable only when its complete subject inputs actually match; otherwise rerun required producer cases against the frozen final candidate. The finalizer writes to private release-control storage outside measured source/build inputs and never edits an approved BUILD payload or attachment.

**Call sites:**
- `scripts/linux-daemon-qualification.mjs`
- `scripts/linux-daemon-signing-ledger.mjs`

### 3.2 `Native qualification and compatibility matrix` — new

Run the actual packaged candidate inside Windows VM WSL on Linux-filesystem stores/repositories/build/fixture roots. Include S1 preflight/native modules/credentials, S2 hostile/stale/reused/missing process authority and descendants, S3 forged/wrong peer/framing/fragmentation/backpressure/cancel/reconnect/all4modes, S4 indexing/watch/persistence/provider/workflow/tool paths, S5 source and delivered managed-lane fresh/running/stopped/update/rollback/recovery/uninstall cases, and both packaged IDE clients/terminal/MCP with real execution-host selection. Pressure/interruption simulation uses owned disposable dedicated Linux filesystem images/mounts and independent durable control/evidence storage; never fill the VM/root/user store volume. Native product deletion stays refused; pressure/observation/interruption tests verify protection, not a new cleanup backend. WSL distribution loss tests use an explicitly disposable fixture distribution/context; never terminate a user distribution or shut down all WSL to simulate failure. Preserve unrelated fixture work as a negative witness. Compare required existing Linux/macOS suites on the exact changed outputs; retain historical evidence only for unchanged fingerprints. Providers run serially with explicit live opt-in and authenticated local CLIs; a skipped prerequisite is unavailable, not full support. The real packaged entry guards accept matching S1 isolated qualification grants, enabling actual install/daemon/IDE/all-mode tests while production anchors remain denied. Include no-daemon bootstrap/status/enrollment, status absence negatives, historical lookup after later operation/restart/uninstall, persistent COMMIT versus request EOF and exact Node/JVM error/terminal/control vectors. Required native failures/actor closure remain unavailable unless observed; no runner key can sign application qualification/production authority.

**Call sites:**
- `scripts/linux-daemon-qualification.mjs`
- `docs/handover/managed-temp-cleanup-t6-t7.md`

### 3.3 `Separate delivery ledger, operator finalization and receipt-last publication` — new

Proposed src/shared/wsl-delivery-handoff.ts and scripts/qualify-wsl-delivery.mjs retain exact sc7 preview/status/finalizer and separate private append-only release-control ledger, outside measured bytes and approved artifacts. The script delegates finalization to a NEW fixed-purpose S8 local handler/coordinator in the registered artifact-owning daemon (proposed src/workflow/wsl-delivery-coordinator.ts), never its own process-local ArtifactStore. No generic lifecycle hook, auto-approval, Story/Epic completion hold or production key. S8 validation produces preview and isolated lifecycle fixture tests. After real suite and all eight current human BUILD approvals, operator finalizeWslDelivery(deliveryId) enters the cohort guard below, then delivery-id journal exclusion: preview→pending-approvals→finalizing→published or recovery-required. Same id/same frozen subject returns identical historical receipt; different subject refuses. Under the guard re-read exact heads, approvals, ranges and immutable native evidence, fsync/read-back index/handoff, then receipt and authoritative published journal record. Successful publication has fixed point Tpub while every approval input is still guarded. A partial receipt file alone is not delivery: readers require matching durable published journal and hashes. Unknown flush/read-back remains recovery, even if file rename happened. Restart reacquires the same guard and revalidates before declaring an uncertain attempt published; changed heads cannot be relabeled as the old snapshot. Finalizer never mutates lifecycle records, signs production or invokes unavailable reviews. Workflow completed remains necessary historical evidence, not a receipt or T7 admission. Receipt/status and activation semantics are specified separately below; source/output/environment/policy changes still require affected reruns, never edits to measured flags or approved BUILD attachments.

**Call sites:**
- `scripts/linux-daemon-qualification.mjs`
- `scripts/linux-daemon-signing-ledger.mjs`
- `docs/handover/managed-temp-cleanup-t6-t7.md`
- `src/workflow/gates.ts`
- `src/workflow/artifact-core/lifecycle-service.ts`
- `src/workflow/team/signoff.ts`

### 3.4 `Governed cleanup-contract reconciliation` — new

Default sc7 cleanupContractState is requires-governed-revision and destructiveCleanupQualified is the literal false. Link the current cleanup ISSUE/LLD/PLAN/task/BUILD prerequisite records and exact delivered lifecycle/IPC/packaging evidence, but do not modify their requirements or task state here. S8 routes the incompatible nativeWindows/NTFS wording to the cleanup owner via the normal triage/tracked revision→present→human approval chain. revised-and-approved is allowed only after the specific affected current artifact revisions, functional/acceptance/test mappings and human approvals cover the actual intended WSL filesystem deployment; record their ids/paths/content hashes in the referenced reconciliation record. A delivery handoff can remain valid while cleanup revision is still required; T7 remains blocked. Even revised-and-approved is prerequisite documentation, never mutation qualification. Preserve historic T6 evidence and managed-temp build rangeBase690ecf038b9ac81a8826e2327d29e5bfc6b4ba49. No out-of-ledger patch, raw approval IPC, external message or automatic tracker completion.

**Call sites:**
- `docs/standalone/close-managed-temp-cleanup-containment-progress-E20261203ed2fcb00/S001/PLAN.md`
- `docs/standalone/close-managed-temp-cleanup-containment-progress-E20261203ed2fcb00/S001/LLD.md`
- `docs/handover/managed-temp-cleanup-t6-t7.md`

### 3.5 `Cohort guard and receipt publication fixed point` — new

Private relationships: one deliveryId binds exactly one immutable execution subject and one approval snapshot; that snapshot references the eight BUILD heads and the finite closure of non-aggregate lifecycle records whose current revision/approval values determine eligibility (including referenced DEF/HLD/LLD/PLAN/TESTS and cleanup reconciliation records only for a revised-and-approved claim). The snapshot contains canonical sorted artifact id, revision/content hash, exact approval/signoff identity, log head and commit-range/reference coordinates and is hashed as buildApprovalSnapshotDigest. Discover the cohort outside locks; acquire ArtifactStore.exclusive for its non-aggregate ids in canonical ascending order using the registered daemon's canonical main-thread store/write queue (workers already borrow that authority). Do not lock STORY/EPIC aggregate records: their existing complete/reopen paths hold aggregate then write members and would deadlock against a reverse acquisition. Eligibility is defined from guarded records, not an unguarded aggregate status. TASK is not needed as an aggregate input; any required cleanup task prerequisite is checked by the separate cleanup owner, not silently included as delivery approval. Enter the coordinator top-level outside all lifecycle/store callbacks. Once all cohort locks are held, re-read heads/log integrity, exact approval validity, evidence links and dependency closure. A changed closure releases all locks and rediscovers with bounded retries; never extend the lockset while holding it. Pending writes/integrity conflicts abort; do not call finishPending, write, update, approval or roll-up under the guard. Only then acquire delivery-id journal exclusion and perform bounded local hash/flush/read-back publication. No provider/network/native suite under locks. Release delivery exclusion before cohort locks; status/inspection may hold delivery exclusion only and never acquire cohort behind it. Concurrent finalizers use this same order, including different delivery ids sharing records. Governed artifact writers/worker authority must use this same daemon owner; refuse if canonical ownership/queue coverage cannot be established (a separate CLI store or per-delivery file lock is insufficient). Raw off-ledger file edits are integrity violations, not participating writers. A revision/reject either commits before guard validation and is rejected, or waits until after durable Tpub. The NEW S8-specific handler/coordinator is tracked implementation work within S8; no existing endpoint or automatic cross-artifact transaction is claimed.

**Call sites:**
- `src/workflow/artifact-core/store.ts`
- `src/workflow/artifact-core/lifecycle-service.ts`
- `src/workflow/artifact-core/write-authority.ts`
- `src/daemon/threads/artifact-write-authority.ts`
- `src/daemon/lifecycle-registry.ts`
- `src/workflow/gates.ts`

### 3.6 `Historical receipt and independent activation authorization` — new

Published receipt is immutable point-in-time evidence that the exact snapshot was current and eligible at durable Tpub. It does not promise that approval heads remain current forever. inspectWslDelivery and successful same-id/same-subject retry return that historical receipt without claiming new authorization, even after later revisions; a changed subject cannot reuse the id. Later ordinary development does not erase genuine historical qualification or retroactively revoke an already authorized release. A new production authorization has its own explicit Tauth: the independent authenticated release owner must validate exact receipt, evidence, trust/revocation/sequence floors and current matching approval cohort under the same artifact-owner guard, and commit a protected authorization bound to that snapshot before releasing the guard. A mere unlocked read or validation response is not an authorization; if the external signer is asynchronous, its prepared nonce/digest is fixed and its protected authorization commit must finish while the guard is held, otherwise abort/retry with fresh validation and no activation. Production keys stay only with the existing release owner, never finalizer/coordinator; this fixed-purpose S8 coordination does not add generic signing or approval authority. Artifact change before Tauth, even with unchanged executables, refuses new activation using the old receipt; qualify/revalidate and use a new delivery id/snapshot as appropriate. Normal change after committed Tauth is not retroactive revocation; explicit authenticated release revocation and key/sequence floors remain authoritative. Actual production grant issuance verifies the committed authorization and exact measured subject under existing release policy. T7 treats historical receipt only as prerequisite proof of the delivered subject; its owner separately verifies the actual deployment, current cleanup-specific approved revisions and destructive qualification. published or a successful historical retry never implies cleanup/activation permission.

**Call sites:**
- `src/workflow/artifact-core/store.ts`
- `src/workflow/gates.ts`
- `scripts/linux-daemon-signing-ledger.mjs`

## 4. Diagrams

- [Sequence diagram](docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S008/sequence-diagram.html)

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc7` | implements | Implement the exact approved HLD r4 sc7 within this Story; details below specify its producer behavior. No sibling contract or implementation is adopted. |
| `sc1` | consumes | Consume the exact approved HLD r4 sc1 without redefining its owner. Role/mode admission, context snapshots, scopes, wire/status/query and grant policy remain those of the owning Story; do not infer implementation from its draft. |
| `sc2` | consumes | Consume the exact approved HLD r4 sc2 without redefining its owner. Role/mode admission, context snapshots, scopes, wire/status/query and grant policy remain those of the owning Story; do not infer implementation from its draft. |
| `sc3` | consumes | Consume the exact approved HLD r4 sc3 without redefining its owner. Role/mode admission, context snapshots, scopes, wire/status/query and grant policy remain those of the owning Story; do not infer implementation from its draft. |
| `sc4` | consumes | Consume the exact approved HLD r4 sc4 without redefining its owner. Role/mode admission, context snapshots, scopes, wire/status/query and grant policy remain those of the owning Story; do not infer implementation from its draft. |
| `sc5` | consumes | Consume the exact approved HLD r4 sc5 without redefining its owner. Role/mode admission, context snapshots, scopes, wire/status/query and grant policy remain those of the owning Story; do not infer implementation from its draft. |
| `sc6` | consumes | Consume the exact approved HLD r4 sc6 without redefining its owner. Role/mode admission, context snapshots, scopes, wire/status/query and grant policy remain those of the owning Story; do not infer implementation from its draft. |

## 6. Error paths

**Error cases**

- **Native environment or required capability is unavailable** (recoverable)
  - Detection: S1 live observation/policy, required native probe or exact case inventory reports unavailable/failed/mismatched context.
  - Response: Refuse the affected operation, preserve state/evidence and report unavailable. Do not switch distro/user/runtime or count skipped native cases as passed.
  - User impact: The selected environment needs explicit repair/qualification; unrelated work and data stay intact.
- **Evidence set has missing, skipped, duplicated or wrong-subject cases** (recoverable)
  - Detection: Canonical index verifies exact required IDs, source/artifact/environment/log hashes, result state and retained actor closure against trusted policy.
  - Response: Return evidence-incomplete; preserve preview and never mark required omissions optional.
  - User impact: No partial run becomes complete Windows/WSL support.
- **Evidence signature, channel, anti-replay floor or source/output changes** (recoverable)
  - Detection: Independent producer/qualification/production key roles, sequence floor and before/after fingerprints fail or no longer match.
  - Response: Invalidate the affected subject, require rerun/requalification and withhold public promotion; do not re-sign stale evidence as new.
  - User impact: Support claims stay scoped to actual authenticated bytes/context.
- **Current Story human approval is absent/stale or S8 still pending** (recoverable)
  - Detection: Inside canonical daemon cohort guard, re-read all eight BUILD heads and referenced non-aggregate eligibility closure, log integrity, exact approval/signoff revisions/content hashes/ranges and evidence subject.
  - Response: Retain separately visible preview/pending-approvals/recovery delivery state; no published receipt means no release/T7 admission even after workflow completion. Never approve artifacts, rewrite an approved BUILD payload, invoke an unused callback or edit measured policy. Reconcile same delivery id/subject under exclusion before retry.
  - User impact: Human gates remain real and the finalization order avoids circular self-approval.
- **Old cleanup requirements or their approvals still describe NTFS/native Windows** (recoverable)
  - Detection: Exact legacy cleanup revisions and approvals do not yet cover the intended WSL deployment; finalizer makes no revised-and-approved claim.
  - Response: This is the expected requires-governed-revision state, not a delivery failure. If delivery evidence/current approvals otherwise satisfy the guarded publication protocol, publish receipt/handoff with cleanupContractState requires-governed-revision and destructiveCleanupQualified false. Keep T7 blocked and route revision to its owner; never auto-edit or approve cleanup artifacts.
  - User impact: No WSL evidence masquerades as NTFS or destructive authorization.
- **Qualification fixture/actor cannot close or final publication is uncertain** (recoverable)
  - Detection: Owned runner child/mount/image/distribution teardown and atomic index/handoff flush/read-back evidence are incomplete.
  - Response: Retain separately visible preview/pending-approvals/recovery delivery state; no published receipt means no release/T7 admission even after workflow completion. Never approve artifacts, rewrite an approved BUILD payload, invoke an unused callback or edit measured policy. Reconcile same delivery id/subject under exclusion before retry.
  - User impact: No orphan fixture or ambiguous report is hidden as a pass.
- **A revised-and-approved cleanup claim has absent or mismatched references** (recoverable)
  - Detection: Guarded exact reconciliation references/functional/acceptance/test mappings and human approvals fail the claimed current WSL contract.
  - Response: Refuse publication with that claim. Correct the governed references or explicitly submit the honest requires-governed-revision handoff under matching delivery input; never silently turn a failed claim into approval. Valid delivery with honest pending reconciliation is allowed.
  - User impact: T7 stays blocked; neither reconciliation value grants destructive cleanup.
- **Approval changes or cohort membership shifts during finalization** (recoverable)
  - Detection: Canonical guarded head/log/reference comparison differs from frozen eligibility snapshot, or writer queue coverage cannot be proved.
  - Response: Release locks and boundedly rediscover on membership drift; refuse/pending on stale approval. Do not publish stale receipt or repair lifecycle under held locks. After Tpub historical receipt remains immutable, but new activation needs guarded Tauth revalidation.
  - User impact: A valid past delivery is distinguishable from new production permission.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Delivery qualifies before cleanup contract revision | Final handoff may state delivery-qualified with cleanupContractState requires-governed-revision; T7 remains blocked and destructiveCleanupQualified stays false. |
| All fixture lifecycle records are approved in tests | They prove validator logic only; real finalization still checks actual current human BUILD approvals after S8 approval. |
| Historical Linux/macOS/T6 evidence exists | Reuse only unchanged fingerprint-scoped compatibility evidence; never count it as a native WSL/NTFS pass. |
| Pressure/interruption fixture needs privileged mount setup | Use a separately operator-provisioned disposable Linux filesystem and independent control storage; no runtime privilege escalation or user/root volume filling. |
| Complete evidence is archived for portability | Archive inventory/hash/path/size safety must be verified; a signature/archive cannot substitute for case outcomes or human gates. |
| Workflow Story/Epic completes immediately after S8 BUILD approval | Delivery remains pending until the explicit operator-invoked receipt-last finalizer succeeds. Release and T7 must not treat generic roll-up or preview booleans as delivered support. |
| Production activation follows a successful full isolated candidate run | Existing release owner signs external activation/grant after published receipt and exact real approvals; measured source/archive/manifest/runtime/policy/schema/client bytes stay unchanged. Changed bytes/environment require affected reruns, not post-test flag edits. |
| Same delivery retry after relevant BUILD revision/rejection with unchanged executables | Return identical immutable historical receipt only; it attests Tpub. New production authorization before Tauth refuses on current-snapshot mismatch. Existing committed authorization is governed by explicit release revocation, not automatic historical erasure. |
| Artifact writer requests revision after last validation read but before receipt durability | Writer shares canonical queue and waits until cohort released after Tpub. If it committed earlier, guarded comparison sees changed revision and refuses. Partial rename/fsync uncertainty never exposes published through status. |

**Invariants to preserve**

- The daemon owns stores; existing IPC methods/payloads and human workflow approval semantics remain authoritative. [[c1]]
- Only the Story's approved HLD contracts are implemented; sibling designs and native support remain separate gates. [[c2]]
- Separate trust/qualification/production signing, actual required native case proof and anti-replay remain; handoff is never destructive-filesystem authority. [[c3]]
- Apply approved HLD r4 role/mode/scoped ownership and shared schema boundaries. Installer control is not application authority; lifecycle completion is not published delivery. Native evidence remains unverified and no WSL destructive cleanup is enabled. [[c90]]

## 7. Test strategy

**Test framework:** `Existing node:test + node:assert/strict *.test.ts and the owned npm test coordinator under Node22.22.1+ within22.x. Native cases run in the actual Windows VM/WSL context, with backend/pressure/interruption fixtures on the WSL Linux filesystem; missing access/cases are unavailable, never pass.`

**Test levels**

- **contract** — Exact cases, hashes, environment/build/client subject, trust/approval revisions and closure cannot be forged/mixed.
  - Subjects: `contract: WSL delivery index rejects incomplete or mixed-subject evidence`
  - Fixtures: `Independent complete/incomplete/wrong-source/wrong-boot-policy/duplicate/skipped/revoked-key/stale-output evidence vectors.`
- **integration** — Preview remains non-authorizing while S8/anyStory approval missing; immutable same-subject finalizer positive path uses isolated lifecycle fixtures.
  - Subjects: `integration: WSL delivery finalization waits for every current human build approval`
  - Fixtures: `Fixture-only approved records plus actual pending-record refusal, source-range/hash drift and uncertain publication tests; no real auto-approval.`
- **live** — Actual matched runtime/lifecycle/IPC/backend/provider/install/recovery/terminal/MCP/bothIDE/pressure/interruption suites.
  - Subjects: `live: exact Windows WSL complete delivery and failure matrix`
  - Fixtures: `Disposable native VM/WSL Linux filesystem fixtures, independent control/evidence, serial live providers and complete retained child/mount/image closure.`
- **integration** — Prior Linux/macOS release behaviors and production/evidence/qualification keys/floors remain independent.
  - Subjects: `integration: WSL delivery preserves native compatibility and signing isolation`
  - Fixtures: `Actual changed-platform suites and fingerprint-scoped unchanged historical records; never relabel WSL as full-system-vm/native.`
- **integration** — requires-governed-revision persists for old/mismatched approvals; approved revision references are checked and destructive flag remains literalfalse.
  - Subjects: `integration: WSL cleanup handoff cannot satisfy unrevised NTFS task`
  - Fixtures: `Exact current cleanup artifact/task/test/hash fixtures plus governed-revised approved fixtures; historical T6/rangeBase preserved.`
- **integration** — Exercise actual approval/completion ordering and fail closed on publication uncertainty.
  - Subjects: `integration: WSL delivery remains pending after workflow rollup until receipt publication`
  - Fixtures: `Real lifecycle service/approval-path fixtures with current BUILD records and separate S8 ledger; inject finalizer/fsync/rename/read-back failure after roll-up.`, `Same-id/same-subject retry, same-id/different subject, changed/revoked/stale approval snapshot, no approval/signing keys in finalizer and no approved payload edits.`
- **integration** — Prove full isolated packaged proof can support separately authorized activation without self-reference or mutation.
  - Subjects: `integration: WSL production activation preserves measured candidate bytes`
  - Fixtures: `Frozen complete source/bundle/VSIX/ZIP/launcher/schema/policy inventories and independent signature roles/floors; actual guard path fixture.`, `No-daemon setup, full candidate journeys, published versus preview receipt, same payload with external signature/grant, changed policy/env/output and qualification-key-on-production negatives.`
- **integration** — Resolve R2-01 with distinct honest pending and false-approved cases.
  - Subjects: `integration: WSL truthful pending cleanup revision permits delivery but never T7`
  - Fixtures: `Complete delivery/current BUILD approvals plus unrevised NTFS cleanup => published exact receipt, requires-governed-revision and destructive false; T7 refused.`, `False revised-and-approved missing/mismatched current references => refuse that claim; explicit honest fallback may publish; no independent destructive qualification inferred.`
- **integration** — Prove daemon queue coverage, sorted cohort guard, fixed Tpub and no lock inversion.
  - Subjects: `integration: WSL receipt publication serializes current approval cohort`
  - Fixtures: `Pause before individual reads/after final read/before receipt rename/fsync. Revise/reject any referenced approval input with executable bytes unchanged: before guard invalidates; inside guard waits until after Tpub.`, `Real ArtifactStore/LifecycleService and worker authority fixtures; concurrent finalizers same/different ids, closure membership drift with release-and-retry, aggregate cascade interleaving without acquiring aggregate locks.`, `Injected pending journal/integrity/owner-coverage failures; no write/update/finishPending under guard; receipt rename without durable published journal stays recovery. Crash recovery reacquires full guard and refuses stale snapshot.`
- **integration** — Separate Tpub snapshot history, exact same-id retry and protected Tauth authorization.
  - Subjects: `integration: WSL historical receipt never grants fresh activation`
  - Fixtures: `Publish at Tpub then revise/reject referenced BUILD with identical executables: inspect/retry returns unchanged historical receipt, new Tauth refuses.`, `Change requested during Tauth waits until protected owner authorization commit; change committed before it refuses. Async signer timeout/nonce mismatch/uncommitted validation result cannot grant activation.`, `Later ordinary change does not erase historical Tpub/Tauth; explicit release revocation/key/sequence floor still blocks per release policy; no production key or lifecycle mutation in coordinator.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `contract: WSL delivery index rejects incomplete or mixed-subject evidence`, `live: exact Windows WSL complete delivery and failure matrix`, `integration: WSL delivery remains pending after workflow rollup until receipt publication`, `integration: WSL production activation preserves measured candidate bytes`, `integration: WSL truthful pending cleanup revision permits delivery but never T7`, `integration: WSL receipt publication serializes current approval cohort`, `integration: WSL historical receipt never grants fresh activation` |
| `ac2` | `integration: WSL delivery preserves native compatibility and signing isolation`, `integration: WSL delivery remains pending after workflow rollup until receipt publication`, `integration: WSL production activation preserves measured candidate bytes`, `integration: WSL receipt publication serializes current approval cohort`, `integration: WSL historical receipt never grants fresh activation` |
| `ac3` | `integration: WSL delivery finalization waits for every current human build approval`, `integration: WSL cleanup handoff cannot satisfy unrevised NTFS task`, `integration: WSL delivery remains pending after workflow rollup until receipt publication`, `integration: WSL truthful pending cleanup revision permits delivery but never T7`, `integration: WSL receipt publication serializes current approval cohort`, `integration: WSL historical receipt never grants fresh activation` |

## 8. Alternatives considered

### 8.1 a1: Immutable evidence index and constrained handoff — **CHOSEN**

Aggregate exact same-subject reports into a bounded hash-checked evidence index and sc7 handoff.

Use sc2 evidence fields and canonical inputs to require every mandatory suite, actual native environment, stable source/artifact hashes and actor closure, plus all Story BUILD approvals. Verify producer trust separately from test outcomes. Emit a non-destructive handoff and keep cleanup contract requires-governed-revision until actual revised approved cleanup artifacts match. Apply all exact approved HLD r4 contracts: independent non-daemon control, isolated actual candidate execution, typed historical status/inspection, persistent-owner commit, shared wire/errors and receipt-gated delivery as relevant to this Story. No implementation or native pass is implied.

### 8.2 a2: Self-contained signed qualification archive

Bundle all immutable reports/logs and a signed manifest into one verified archive before handoff.

Retain same sc7 fields and required evidence/approval gates. Produce a bounded archive with explicit file inventory, safe paths and canonical subject manifest, preserving separate evidence/qualification/production trust and referencing the original lifecycle records.

**Rejected because:** A portable archive can retain sc7 but adds archive path/inventory/size and producer authenticity attack surface. Choose immutable private index/receipt-ledger publication first; packaging an archive never replaces native cases or actual approvals.

## 9. References

- **[[c1]]** `convention` `AGENTS.md`
- **[[c2]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/HLD.md`
- **[[c3]]** `code` `scripts/linux-daemon-qualification.mjs`
- **[[c4]]** `code` `scripts/linux-daemon-signing-ledger.mjs`
- **[[c5]]** `doc` `docs/standalone/close-managed-temp-cleanup-containment-progress-E20261203ed2fcb00/S001/PLAN.md`
- **[[c6]]** `doc` `docs/standalone/close-managed-temp-cleanup-containment-progress-E20261203ed2fcb00/S001/LLD.md`
- **[[c7]]** `doc` `docs/handover/managed-temp-cleanup-t6-t7.md`
- **[[c8]]** `analyze-bundle` `Design-all-first s8 analyzer discovery` — "Four-probe S8 analyzer maps Linux qualification/signing ledger primitives; existing anti-replay sequence and separate qualification/evidence keys are reuse, not WSL support. Seven current PLAN text hi"
- **[[c9]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S008/evidence/design-self-check-2026-12-06.json`
- **[[c10]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DEF.md`
- **[[c11]]** `doc` `docs/testing.md`
- **[[c90]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/HLD.md`
- **[[c91]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-CORRECTIONS.md`
- **[[c92]]** `analyze-bundle` `s1`
- **[[c114]]** `code` `src/shared/source-routing.ts`
- **[[c115]]** `code` `src/shared/source-actor-client.ts`
- **[[c116]]** `code` `src/shared/ipc-client.ts`
- **[[c117]]** `code` `vscode-plugin/src/daemon/controller.ts`
- **[[c118]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGatewayService.kt`
- **[[c119]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/lifecycle/DaemonLifecycleService.kt`
- **[[c120]]** `code` `src/workflow/gates.ts`
- **[[c121]]** `code` `src/daemon/source-update-transaction.ts`
- **[[c122]]** `code` `src/daemon/source-transaction-host.ts`
- **[[c123]]** `code` `src/native/source-actor/main.c`
- **[[c124]]** `code` `src/shared/source-installation.ts`
- **[[c125]]** `code` `src/bin/insrc-source-control.ts`
- **[[c126]]** `code` `src/workflow/artifact-core/store.ts`
- **[[c127]]** `code` `src/workflow/artifact-core/lifecycle-service.ts`
- **[[c128]]** `code` `src/workflow/artifact-core/write-authority.ts`
- **[[c129]]** `code` `src/daemon/threads/artifact-write-authority.ts`
- **[[c130]]** `code` `src/daemon/lifecycle-registry.ts`
