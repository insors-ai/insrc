<!-- insrc:artifact LLD-b96c401021db48d8-s1 -->

# LLD: STORY-b96c401021db48d8-s1 — Prepare WSL and the verified Linux daemon runtime

## Summary

**Epic:** `deliver-native-windows-daemon`
**HLD base run:** `wf-1796558545119-j0ohty`
**HLD effective hash:** `5a34b3c69ee4...`

S1 verifies an explicit WSL selection, reserves a recoverable private installation binding before a daemon exists, and prepares the release-owned Linux runtime/native inventory. It defines immutable measured subjects and separate authenticated installer, isolated full-product qualification and production admission roles. Missing context/evidence refuses without ambient runtime or environment bypass; native support is not yet proven.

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

**Rollout phase:** A — environment and admission
**Owns:** `sc1` (WSL environment and installation binding), `sc2` (Runtime, release provenance and qualification identity)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s2`: Kernel capability and boot/incarnation verification, Linux supervisor/subreaper behavior, gateway-versus-daemon handle distinctions and drain evidence. Its process implementation stays private; downstream code sees retained lifetime references and explicit unresolved outcomes. Own request/transaction/installation scope capabilities, persistent ownership COMMIT/receipt and interrupted handoff reconciliation. Signal/supervisor implementation remains private; S5 chooses intent/selection and transaction ordering. — owns `sc3`
- `s3`: Windows argv launch and WSL bootstrap/Unix gateway internals, control framing, peer verification and RPC/MCP/terminal transport modes. Public session semantics are shared; no client implementation or storage access belongs here. Own exact open/admit/channel/close port, mode-state admission table, shared failure/cause registry, terminal/control byte framing and generated Node/JVM vectors. S5 composes its logical command codec/handler onto S3 framing after that Story lands; S3 never imports the later S5 schema/implementation; no live daemon prerequisite on fixed control admission. — owns `sc4`
- `s4`: Canonical repository/locator verification and the full backend/provider/credential/watcher/tool workload suite on the WSL filesystem. Mapping implementations and per-tool compatibility adapters are private; consumers use the canonical location and capability reports. Qualify guarded actual backend/provider paths under isolated candidate authority, retain canonical paths and cleanup refusal; fixtures do not redefine admission or release authorization. — owns `sc5`
- `s5`: Authenticated source/managed installer routing, transactional activation/update/rollback/recovery, Windows-facing setup wrappers and exact durable outcome decoding. The Linux journal implementation remains private and host clients cannot become a second release authority. Own authoritative status/inspect-operation producer, operation-id ledger/tombstones, exact input digest and source/managed transaction integration including commit-before-success. New Linux managed activation and WSL promotion adapter are explicit delivery work; operation ledger internals and signing/release invocation remain private. — owns `sc6`
- `s6`: Terminal/MCP packaging and registration plus VS Code Windows/remote-host integration, context selection, file-link mapping and native user-flow evidence. It implements shared contracts and cannot own a shared transport contract needed by the independent JetBrains branch. Implement shared factory/codecs/status/query/error semantics in terminal/MCP/VS Code host adapters; explicit enrollment/setup consent, truthful delivery state and no mutation replay. No independent transport/status schema or daemon runtime on ambient Windows Node.
- `s7`: JVM process/stream adapter and packaged JetBrains discovery/control/settings/reconnect implementation. It consumes the same profile, location and transport contracts without introducing a client-owned store or release selector. Implement the same wire/status/query/error and lifetime contract in JVM/packaged assets, with off-EDT disposal and context-scoped single flight. No independent schema, release selector or unknown-absence fallback.
- `s8`: Exact artifact/environment qualification aggregation, negative/native failure matrix, compatibility signoff and the external cleanup-contract reconciliation handoff. S6/S7 private UI details are evidenced rather than adopted as shared architecture. Own separate delivery-id journal/finalizer/status/receipt, native full candidate proof, real approval snapshot and receipt-last publication. Workflow completion and delivery readiness are distinct; downstream release/cleanup owners consume published proof. No generic approval hook, BUILD payload rewrite, approval automation or production key. — owns `sc7`

## 2. Contract details

**Surface level:** internal-shared

### 2.1 `WslSelectionV1`

```typescript
interface WslSelectionV1 {
 readonly version: 1;
 readonly profileId: string;
 readonly generation: number;
 readonly windowsOwnerSid: string;
 readonly distributionName: string;
 readonly registrationIdentity: string;
 readonly linuxUser: string;
 readonly linuxUid: number;
 readonly linuxHome: string;
 readonly filesystemPolicy: 'wsl-linux';
}
```

**Returns:** `WslSelectionV1` — Exact HLD r4 sc1 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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

### 2.2 `WslBindingV1`

```typescript
interface WslBindingV1 extends WslSelectionV1 {
 readonly installationId: string;
 readonly stateRoot: string;
}
```

**Returns:** `WslBindingV1` — Exact HLD r4 sc1 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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

### 2.3 `WslContextRefV1`

```typescript
type WslContextRefV1 =
 | { readonly kind: 'selection'; readonly selection: WslSelectionV1 }
 | { readonly kind: 'enrolled'; readonly binding: WslBindingV1 };
```

**Returns:** `WslContextRefV1` — Exact HLD r4 sc1 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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

### 2.4 `WslEnvironmentObservation`

```typescript
interface WslEnvironmentObservation {
 readonly hostBuild: string;
 readonly hostArch: 'x64';
 readonly wslVersion: string;
 readonly distributionMode: 2;
 readonly kernelRelease: string;
 readonly distributionRelease: string;
 readonly bootId: string;
 readonly linuxArch: 'x64';
 readonly filesystemType: string;
 readonly capabilityProfile: string;
}
```

**Returns:** `WslEnvironmentObservation` — Exact HLD r4 sc1 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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

### 2.5 `WslEnrollmentIntentV1`

```typescript
interface WslEnrollmentIntentV1 {
 readonly version: 1;
 readonly enrollmentId: string;
 readonly selection: WslSelectionV1;
 readonly bootstrapArtifactDigest: string;
 readonly installationPurpose: 'qualification' | 'production';
}
```

**Returns:** `WslEnrollmentIntentV1` — Exact HLD r4 sc1 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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

### 2.6 `enrollWslSelection`

```typescript
declare function enrollWslSelection(intent: WslEnrollmentIntentV1, signal: AbortSignal): Promise<WslBindingV1>;
```

**Parameters:**
- `intent: WslEnrollmentIntentV1` — Exact approved sc1 input; validated by its owning Story before effects.
- `signal: AbortSignal` — Exact approved sc1 input; validated by its owning Story before effects.

**Returns:** `Promise<WslBindingV1>` — Exact HLD r4 sc1 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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

### 2.7 `WslReleaseIdentityV1`

```typescript
interface WslReleaseIdentityV1 {
 readonly version: 1;
 readonly installationId: string;
 readonly sourceCommit: string;
 readonly linuxTarget: 'linux-x64';
 readonly nodeVersion: '22.22.1';
 readonly manifestDigest: string;
 readonly archiveDigest: string;
 readonly runtimeDigest: string;
 readonly nativeFingerprint: string;
 readonly qualificationProfile: string;
}
```

**Returns:** `WslReleaseIdentityV1` — Exact HLD r4 sc2 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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

### 2.8 `WslEvidenceV1`

```typescript
interface WslEvidenceV1 {
 readonly version: 1;
 readonly profileId: string;
 readonly bindingGeneration: number;
 readonly environmentFingerprint: string;
 readonly artifactFingerprint: string;
 readonly suite: string;
 readonly result: 'pass' | 'fail' | 'unavailable';
 readonly logDigest: string;
 readonly actorsClosed: boolean;
}
```

**Returns:** `WslEvidenceV1` — Exact HLD r4 sc2 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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

### 2.9 `WslQualificationGrantV1`

```typescript
interface WslQualificationGrantV1 {
 readonly version: 1;
 readonly domain: 'wsl-qualification-v1';
 readonly artifactFingerprint: string;
 readonly environmentFingerprint: string;
 readonly harnessFingerprint: string;
 readonly installationId: string;
 readonly fixtureNamespaceDigest: string;
 readonly admissionPolicyDigest: string;
 readonly sequence: number;
}
```

**Returns:** `WslQualificationGrantV1` — Exact HLD r4 sc2 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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

### 2.10 `WslActivationGrantV1`

```typescript
interface WslActivationGrantV1 {
 readonly version: 1;
 readonly domain: 'wsl-activation-v1';
 readonly artifactFingerprint: string;
 readonly environmentFingerprint: string;
 readonly admissionPolicyDigest: string;
 readonly deliveryReceiptDigest: string;
 readonly sequence: number;
}
```

**Returns:** `WslActivationGrantV1` — Exact HLD r4 sc2 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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

### 2.11 `WslAdmissionRefV1`

```typescript
type WslAdmissionRefV1 =
 | { readonly role: 'installer'; readonly authenticatedArtifactDigest: string }
 | { readonly role: 'qualification'; readonly signedGrantDigest: string }
 | { readonly role: 'production'; readonly signedGrantDigest: string };
```

**Returns:** `WslAdmissionRefV1` — Exact HLD r4 sc2 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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

### 2.12 `resolveOwnedToolchain`

```typescript
function resolveOwnedToolchain(installationRoot: string, stateRoot?: string, migration?: boolean): Promise<OwnedToolchain>;
```

**Parameters:**
- `installationRoot: string` — Canonical Linux installation/release root already authorized by the existing source or bundle owner.
- `stateRoot: string` _(optional)_ — Canonical private Linux state root bound to this installation; existing default retained.
- `migration: boolean` _(optional)_ — Existing authenticated migration behavior; never a WSL qualification bypass.

**Returns:** `Promise<OwnedToolchain>` — Existing owned node/npm/identity result after current archive/inventory verification. In an installed WSL path, also require valid sc1/sc2 admission before executing scripts or package hooks.

**Errors:**
- `wsl-unavailable` when Required host observation/interop unavailable; a WSL hint or kernel marker cannot be positively verified.
- `wrong-context` when Profile, current registration, Linux UID/home/install/state root or generation differs.
- `unqualified` when Deployment/artifact/native evidence absent, failed, unavailable, stale, revoked or missing required capability; public enablement absent.
- `runtime-mismatch` when Node/npm/archive/native inventory differs from the current authenticated Linux runtime authority.

**Preconditions:**
- Outside WSL retain existing behavior and signature. WSL observation is obtained from live host/Linux probes, not accepted from environment variables or host file paths.
- Untrusted package/candidate code cannot execute until its existing release provenance and runtime owner authorize it. Candidate probe runs have isolated qualification-only authority, never a production override.

**Postconditions:**
- Never return ambient Windows/Linux Node/npm or widen generic Linux runtime qualification.
- No npm install/rebuild on launch; no source selector, Darwin installation or writable-format change.

### 2.13 `resolveSourceLaunch`

```typescript
function resolveSourceLaunch(stateRoot?: string, expectedRoot?: string): Promise<SourceControlRoute | undefined>;
```

**Parameters:**
- `stateRoot: string` _(optional)_ — Existing private source selector root inside the bound Linux filesystem.
- `expectedRoot: string` _(optional)_ — Existing expected canonical installation root.

**Returns:** `Promise<SourceControlRoute | undefined>` — Existing verified selected route, or undefined only for genuinely absent legacy source authority. WSL admission is enforced before installed launch and before any absence-driven legacy fallback.

**Errors:**
- `wrong-context` when WSL binding no longer matches Linux installation, host registration or immutable generation.
- `unqualified` when WSL launch admission absent or changed; this is fatal rather than undefined.
- `recovery-required` when Existing active transaction or uncertain enrollment publication prevents launch.

**Preconditions:**
- The existing Linux controller remains the only release selector; host profiles reference installation identity, not a second selected commit.
- All installed WSL source/bundle entry paths pass the same pre-execution guard. Direct WSL-native terminal/MCP entry is included; caller flags/env cannot omit it.
- Application-only route: never use it to admit fixed pre-install/status/enrollment/controller control. Actual packaged qualification entry is allowed only by matching fixture-scoped grant; production needs its distinct activation grant.

**Postconditions:**
- Existing selected/candidate/prior and active transaction semantics preserved.
- No database access, daemon RPC/gateway implementation, lifecycle effect or sibling contract is introduced by resolving admission.

## 3. Data model changes

### 3.1 `Verified selection, binding and fixed bootstrap` — new

Implement sc1 selection and binding codecs in proposed src/shared/wsl-environment.ts with exact HLD fields and strict codecs. Proposed scripts/wsl-environment.ps1 is a Windows-only read-only observation/enrollment utility using current token SID, trusted system wsl.exe, WslGetDistributionConfiguration for registered mode and a versioned OS registration-state probe for registration identity. That documented API does not expose a registration GUID. The registration probe records the per-user registration key identity and opened backing-location identity, checks name/identity before and after the Linux probe and refuses unqualified layouts, duplicate/ambiguous registrations and replacement. No human-readable localized list output is treated as identity. Registry keys are routing observations, not proof against the controlling Windows account; combine them with the independently checked Linux anchor. Windows profile generation files live under a current-user-only local application directory, reject inherited broad write ACLs and reparse traversal, and use opened-handle identities, bounded reads, OS locking and compare-generation publication. No host Node prerequisite. Host probe launch uses fixed verified code, a scrubbed environment and explicit distribution/user argv with qualified Windows quoting; no shell interpolation/default context. S1 owns the reusable authenticated installer/bootstrap and owned Linux runtime admission independent of a daemon; S3 owns the later gateway/session and framing, consuming this authority. WslSelectionV1 contains no installation id/stateRoot; WslBindingV1 extends that exact selection only after durable explicit enrollment. The fixed bootstrap is authenticated from signed host/release inventory before execution, never a caller path or environment override. No selected application payload or daemon peer is required for observation/enrollment; installer role cannot run application traffic.

**Call sites:**
- `src/shared/source-routing.ts`
- `src/shared/owned-node-runtime.ts`

### 3.2 `Linux installation enrollment and profile generations` — new

Proposed src/shared/wsl-enrollment.ts owns explicit idempotent S1 enrollment, not daemon installation or release selection. A verified selection may have no binding. Under the intended canonical Linux user namespace, inspect the fixed owned enrollment index and paths with bounded descriptor-relative no-follow checks; unknown legacy/nonempty content, inaccessible metadata or a partial reservation is recovery, never positive absence or permission to overwrite. EnrollmentIntent binds UUID, expected selection/generation, authenticated bootstrap artifact and qualification/production purpose. Reserve a new private installation anchor/UUID with zero release pins and no selected payload before any host active-generation publication. One installation can serve multiple profiles; each committed profile generation has one installation and per-profile monotonic fencing, never a global generation comparison across profiles. No store open/adoption is allowed. Prepare exact pending host/Linux operation/digests, durably reserve Linux anchor, publish host pending state, confirm both read-backs, commit the Linux generation then host active pointer. One-sided/flush/rename uncertainty is fenced and inspectable by enrollment id; retry reconciles the same intent, not a second installation. A crash of the host does not authorize stale lock theft or automatic re-enrollment. Successful enrollment returns binding even while the application payload is absent. New boot reobserves capabilities without changing generation or reusing boot handles. S1 fixed observe/enroll utilities remain independent of S3/S5 and cannot execute arbitrary control/application commands.

**Call sites:**
- `src/shared/source-installation.ts`
- `src/shared/source-routing.ts`

### 3.3 `WslEnvironmentObservation` — new

Proposed scripts/wsl-environment-probe.sh and src/shared/wsl-environment.ts report only read-only native observations. Record exact host build/architecture, WSL executable/version/distro mode, Linux kernel/architecture/glibc/OS release, explicit effective UID/GID/home, boot id, root filesystem and actual mount topology for checkout/runtime/state/build/fixtures. Initial candidate is Windows11 x64 + WSL2 + Ubuntu24.04 amd64/glibc + Node22.22.1, but exact versions and mounted identities are unknown until native preflight. Require non-root user, WSL interoperability needed for live host context re-observation, Unix sockets/peer credentials, file locks/rename/fsync/no-follow and the reused Linux process capability prerequisites; probe capability availability only, leaving lifetime implementation/qualification to S2. Require current distro/user from explicit host launch and live Linux credentials, not WSL_DISTRO_NAME/WSL_INTEROP alone. Kernel WSL markers and environment hints trigger conservative detection; hints never grant support and a known WSL marker cannot be hidden by unsetting env. The initial qualified stock-kernel profile excludes unrecognized/custom kernels. Missing interop or unverifiable deployment yields unavailable. Stores/source/build/runtime/fixtures must resolve to WSL Linux ext4 with verified actual mount identity; reject DrvFS/9P/CIFS/NTFS, symlink escapes and nested foreign mounts. Windows registration/profile metadata itself may reside on host storage; it is never a backend or pressure fixture. Inventory commands may cold-start only the explicitly selected distribution; no install/convert/update/terminate/shutdown/default-user/default-distribution changes. Bounded host/Linux output is versioned JSON UTF-8, at most64KiB, diagnostics on stderr; record warm15s/cold120s observation budgets, and fail explicitly on timeout.

**Call sites:**
- `src/shared/owned-node-runtime.ts`
- `src/shared/source-installation.ts`

### 3.4 `WslReleaseIdentityV1 and WslEvidenceV1` — new

Implement exact sc2 canonical fingerprints, WslQualificationGrantV1, WslActivationGrantV1 and WslAdmissionRefV1 in proposed src/shared/wsl-runtime-admission.ts and src/shared/wsl-evidence.ts. Immutable execution subject covers source commit/tree/lock, archive/manifest, owned Node/npm, native/helper/build output, shipped protocol/schema/client inventory and admission-policy bytes. External signatures/grants/evidence/approval snapshots/delivery ledger records are separately hashed envelopes, excluded from their own execution subject. Freeze policy before measurement: it authorizes verified installer, isolated qualification and production roles and has no mutable public-enabled flag. Qualification grant is signed by the authenticated qualification role and binds artifact/environment/policy, exact installation/harness/fixture namespace and independent monotonic sequence/revocation floor. It admits actual guarded packaged entry paths after their Stories exist, including full daemon/client/gateway workloads inside that private qualification installation; it cannot target a production anchor or user data. Installer proof admits only fixed observe/enroll/status/install/recovery controls, never application execution. Production activation is a distinct signed role/domain naming unchanged measured bytes, matching environment/policy and a published delivery receipt digest; the existing release owner verifies full receipt/approval/evidence before signing. S1 verifies the generic signed activation envelope without importing S8 code or trusting a digest/actorsClosed assertion. Environment fingerprint covers stable host/WSL/kernel/distro/glibc/UID/home/registration/backing/mount/capability/tool-policy inputs; volatile boot/free-space/counters and designated per-case fixture identities remain independently checked live observations. Canonical sorted-key UTF-8, domain separation, duplicate-key rejection and fixed ordering have independent golden hashes. Existing Linux verifier only admits native/full-system-vm, and Darwin promotion is target-specific: define separate WSL evidence/grant verification without relabeling or weakening either. Source and bundle receipts keep distinct trust owners. Early S1 runtime evidence is partial; when later outputs change the frozen subject, S8 must rerun affected earlier cases against final bytes rather than relabel old evidence.

**Call sites:**
- `src/shared/managed-release-trust.ts`
- `src/daemon/managed-release-staging.ts`
- `src/daemon/source-store-inspection.ts`
- `src/shared/source-installation.ts`

### 3.5 `Installed WSL admission and native build inventory` — invariant-change

Before installed effects/imports/store access/fallback, select admission by verified role and current state. Fixed S1 installer/bootstrap observe/enroll/status paths verify their independent authenticated bootstrap/runtime and need no selected payload/daemon. Installed application source/bundle and direct WSL-native CLI/MCP paths require current enrolled binding, exact authenticated release/runtime, policy and either matching isolated qualification grant or production activation grant. Qualification is an actual packaged execution mode under trusted fixture authority, not a probe-only bypass and never an env-selected override. Production remains denied without its own grant. scripts/node-runtime-env.sh, scripts/insrc, scripts/insrc-mcp, scripts/daemon-ctl.sh and release/installer inventory guard their corresponding role before dispatch; preserve public filenames. src/bin/insrc-mcp.ts dynamic import stays behind admission; src/cli/index.tsx and src/daemon/index.ts defer effectful imports without relying on sibling import ordering. Fixed proposed src/bin/insrc-wsl-environment.ts exposes observe/enroll/verify/qualify developer/bootstrap operations only, not daemon command forwarding. ResolveSourceLaunch is application routing and cannot substitute for the independently trusted installer/controller route. Native candidate preparation runs npm ci/build in a fresh Linux-filesystem checkout with authenticated owned Node/npm and pinned native headers, never inside user stores. Inventory every actual native dependency from the lock/package tree (at least tree-sitter plus all shipped grammars, LMDB, LanceDB, DuckDB, fs-ext, keytar/libsecret and shipped helper executables), their resolved bytes/ELF architecture/linked libraries and compiler/build inputs; the existing five-module smoke is a subset, not sufficient AC1 proof. Load through the candidate's resolver, exercise parse/LMDB/Lance persistence/DuckDB query/flock, and isolate credential smoke in a disposable D-Bus/Secret Service session with synthetic data and confirmed deletion. Required executable inventory includes exact compiler/Python/Bash/Git/package binaries and native helpers; cloud CLI/Ollama availability is reported without credential contents or live LLM calls; full provider/workload behavior belongs to S4. Live S1 evidence requires no skipped required case and confirmed probe/fixture cleanup; a full Windows-host/WSL run is mandatory and bare Linux cannot substitute.

**Call sites:**
- `src/bin/insrc-release-bootstrap.ts`
- `src/bin/insrc-source-recovery.ts`
- `src/cli/services/daemon.ts`
- `src/cli/services/maintenance.ts`
- `src/shared/source-routing.ts`
- `src/shared/owned-node-runtime.ts`

## 4. Diagrams

- [ER model](docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/er-model.html)
- [Sequence diagram](docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/sequence-diagram.html)

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc1` | implements | Implement the exact approved HLD r4 sc1 within this Story; details below specify its producer behavior. No sibling contract or implementation is adopted. |
| `sc2` | implements | Implement the exact approved HLD r4 sc2 within this Story; details below specify its producer behavior. No sibling contract or implementation is adopted. |

## 6. Error paths

**Error cases**

- **WSL missing, stopped cold-start fails, host probe unavailable or unsupported mode/version** (recoverable)
  - Detection: Trusted system executable/API lookup or bounded exit/status observation fails; registered mode is not2; host/Linux observation cannot be matched before deadline. Never infer success from a process spawn or env hint.
  - Response: Return wsl-unavailable or unqualified with the failed stage/HRESULT/exit and bounded stderr. Do not install, convert, elevate, change defaults or try another distro/user/runtime. A timed-out probe stays owned until closure is confirmed; unresolved Linux descendants keep the qualification run fenced.
  - User impact: Setup/launch is unavailable with an actionable capability report; previous installation/data and unrelated WSL work remain intact.
- **Wrong/replaced registration, SID, Linux user/home, installation anchor or profile generation** (recoverable)
  - Detection: Compare current token SID and version-qualified registration observation before/after the explicit Linux probe; effective UID/home/private anchor and current generation differ from the immutable binding or read-back digest.
  - Response: Return wrong-context, keep original binding/evidence, and require explicit enrollment of a new generation. Never rewrite a remembered name into a new registration or adopt stores silently.
  - User impact: User must select and enroll the intended environment; no request reaches a substitute installation.
- **Unsafe private storage, alias or host-mounted backend path** (recoverable)
  - Detection: Opened-handle ACL/owner/reparse and final-path/file-identity checks on Windows, and descriptor no-follow/owner/link/size/filesystem/mount checks on Linux, fail or change during use. Bounded decoding detects duplicate keys, overflows or unknown required schema.
  - Response: Return wrong-context, unsafe-storage or version-unsupported before publication or installed execution. Preserve conflicting bytes for bounded diagnostics; do not fix permissions, follow an alias or delete unknown content automatically.
  - User impact: No launch or enrollment until storage/context is repaired explicitly; no user data is touched.
- **Concurrent enrollment, failure after rename/flush, or one-sided host/Linux commit** (recoverable)
  - Detection: Expected profile generation or operation/digest comparison fails; pending records remain; write/flush/rename acknowledgement is missing; read-back shows a pending/committed state that does not match both sides.
  - Response: Return conflict before effects or uncertain-after-write/recovery-required after possible publication. Resume inspection only for the same operation id and digests, fencing older generations at the Linux anchor. No blind retry, rollback to an older authority or distributed-atomicity claim.
  - User impact: Enrollment may need explicit reconciliation; installed admission remains closed until a single consistent generation is proven.
- **Runtime/native files, release authority, qualification policy or trust floor drifts** (recoverable)
  - Detection: Re-run existing release/channel/pin and owned Node/npm archive/inventory verification; compare canonical runtime/native/helper/output hashes, expected target/ABI and authenticated WSL deployment policy. Source transaction remains pending or selector changes during admission.
  - Response: Return runtime-mismatch, unqualified or recovery-required. Revalidate under the selected authority; no ambient Node/npm, launch-time npm rebuild, unsigned evidence promotion or fallback on undefined source route.
  - User impact: Start/setup cannot execute the changed candidate; prior data/release evidence is retained for the owning controller.
- **Required native build/load, filesystem primitive, keyring fixture or helper capability fails** (recoverable)
  - Detection: Serial candidate build/native/behavior cases record actual exit/result plus output fingerprints; expected required case set is not identical, a case skips/unavailable, ABI/linked library differs or the owning runner cannot confirm all probe children/fixture work ended.
  - Response: Record fail/unavailable in sc2 with logs and actorsClosed:false where appropriate; keep candidate qualification and public support disabled. No Linux-host pass, provisioning script, module import subset or native-Windows fixture substitutes.
  - User impact: A precise missing component/capability is reported, without an unsupported launch or false pass.
- **Probe output/arguments are malformed, oversized, spoofed, injected or environment-contaminated** (recoverable)
  - Detection: Strict64KiB versioned UTF-8 framing/codec, required nonce/context pairing, fixed verified entry identity, Windows argv round-trip vectors, scrubbed environment and stderr/stdout separation fail. PATH/WSLENV/loader/npm variables cannot redirect the fixed probe.
  - Response: Return invalid-observation and preserve bounded diagnostics; no eval/shell construction or execution of candidate/package hooks from an untrusted observation. Release verification precedes executable candidate work.
  - User impact: Setup refuses with the failed boundary, without running injected commands or disclosing credentials.
- **Installer, qualification or production authority is used in the wrong role** (recoverable)
  - Detection: Strict signed envelope domain/key/floor plus anchor purpose/harness/fixture/live subject comparison.
  - Response: Return the shared unqualified/grant-invalid mapping before effectful imports. Keep current artifacts/state; no env override or candidate-to-production key promotion.
  - User impact: Authentic candidate code remains isolated; production cannot be enabled by a test or pass file.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Two Windows profiles refer to one existing Linux installation | Each immutable binding has its own profile generation; both reference the same private installation UUID and existing single Linux selector. Enrollment does not create a second daemon/store owner. |
| A valid current profile and unchanged environment after WSL restart | Re-observe a fresh boot and capabilities. Stable environment fingerprint excludes boot id, process ids, mount ids/device numbering, uptime and free-space counters; retain those only in the live report. Stable filesystem UUID/backing registration identity and normalized topology remain fingerprinted. Never reuse boot-specific admission/actor handles. |
| Distribution/user identifiers or Linux paths contain spaces or supported Unicode | Use tested separate-argv Windows quoting and strict value validation. Preserve case/Unicode per each OS identity contract; reject control/option-confusable or unroundtrippable values explicitly. Never normalize two distinct registrations or Linux paths into one identity. |
| A valid stopped distribution is explicitly selected for observation | It may be cold-started solely for the requested bounded read-only probe under the explicit non-root user; no default-distribution change or global WSL termination occurs. Record actual cold-start time and owned probe closure. |
| WSL-native CLI/MCP or a remote extension host avoids the Windows gateway | It still runs the installed environment/release guard, including fresh Windows registration observation through qualified interop. Direct Unix IPC is not an exemption. Disabled/unavailable interop refuses in the initial profile. |
| Bare Linux or supported macOS with no WSL context | Existing runtime qualification and routing remain unchanged. WSL env hints on a non-WSL kernel cannot enable WSL or force another runtime; contradictory observations refuse the WSL request. |
| A qualification-only source candidate before later Epic stories exist | Before later Stories exist, only their implemented S1 runtime preparation/probes can run. The same scoped signed qualification role later admits actual guarded packaged paths in the named private fixture installation; it never opens production/user stores or substitutes partial S1 evidence for S2–S8/T7 delivery proof. |
| Fresh selection or healthy empty enrolled anchor | S1 observation/enrollment uses fixed installer authority without daemon/payload. A healthy empty anchor has zero pins; partial/legacy/inaccessible state is recovery, never absence/adoption. |
| Qualification succeeds but public activation grant is absent | Keep production denied. Final release owner adds external signed activation after published receipt for unchanged measured subject; no policy flag or package byte edit is allowed. |

**Invariants to preserve**

- Installed source/runtime authority never falls back to system Node/npm and never rebuilds native packages during launch. [[c3]]
- The Linux selected/prior/candidate controller and active transaction journal remain the only source release authority; no Windows profile selects a second release. [[c4]]
- Linux/macOS runtime and launch behavior remains qualified separately; generic Linux evidence cannot enable WSL and qualification-only keys cannot authorize production. [[c5]]
- The daemon remains the only store owner; probes use disposable fixtures and never inspect/copy live databases or credentials. [[c1]]
- WSL/native evidence never authorizes managed-temp mutation or satisfies the old native-Windows/NTFS T7 contract; reconciliation belongs to S8 and the cleanup owner. [[c2]]
- Apply approved HLD r4 role/mode/scoped ownership and shared schema boundaries. Installer control is not application authority; lifecycle completion is not published delivery. Native evidence remains unverified and no WSL destructive cleanup is enabled. [[c90]]

## 7. Test strategy

**Test framework:** `Existing TypeScript node:test + node:assert/strict *.test.ts suites under src/shared/__tests__, scripts/__tests__ and src/daemon/__tests__. Run through the owned npm test coordinator under Node22.22.1+ within22.x, with exact selectors and bounded retained child ownership as documented in docs/testing.md. Native WSL cases run inside the actual Windows VM's selected WSL distribution with fixture/source/state/build roots on Linux ext4; host-only or mocked tests do not establish native qualification.`

**Test levels**

- **contract** — Prove sc1/sc2 decoding and canonical cross-language assets without requiring a live VM.
  - Subjects: `contract: WSL V1 schemas preserve HLD fields and reject malformed or unknown authority`, `contract: WSL fingerprints distinguish stable context and exact artifact inputs`
  - Fixtures: `Release-owned V1 schemas and positive/negative golden JSON vectors for future Node/JVM/Shell consumers; duplicate keys/Unicode/integer/size cases.`, `No concrete profile versions are enabled by fixture vectors.`
- **unit** — Test real domain decisions with independent expected outcomes: wrong context, stable identity and missing evidence must refuse before effects.
  - Subjects: `unit: WSL admission rejects mismatched registration user runtime and qualification`, `unit: WSL detection cannot be bypassed by removing or forging environment hints`
  - Fixtures: `Immutable host/Linux observation fixtures with differing SID, registration/backing identity, UID/home/install/generation/kernel/filesystem/runtime/native/policy digests.`, `Independent expected canonical digest vectors, boot/mount-number changes and distinct stable topology changes; no self-generated expected hashes.`
- **integration** — Exercise actual private files, publication faults, concurrent enrollment and installed entry boundaries, with process execution/store-open sentinels.
  - Subjects: `integration: WSL enrollment fences concurrent and interrupted generations`, `integration: installed WSL entries refuse before fallback or startup effects`, `integration: WSL qualification evidence cannot promote production support`
  - Fixtures: `Owned disposable Linux directories and native Windows ACL/reparse/profile files; publication fault points before/after writes/flush/rename and read-back mismatches on both sides.`, `Exact installed source and managed entry matrix, direct compiled daemon/MCP/CLI paths, no-ambient-runtime execution sentinels, clean/corrupt/active/absent source selectors.`, `Separate qualification and production key fixtures with genuine existing trust verification; candidate receipt/unsigned pass/false closure/wrong artifact tests. Native Windows ACL/quoting cases are required, not marked pass from Linux substitutes.`
- **live** — Prove the real host/WSL tuple and runtime preparation, full native dependency inventory and explicit refusals. Pending management access is unavailable coverage, not skip/pass.
  - Subjects: `live: Windows WSL preflight records the exact supported Linux environment`, `live: WSL owned runtime builds and exercises all required native components`, `live: Windows WSL selection rejects wrong context and unavailable capabilities`
  - Fixtures: `Read-only Windows token/WSL/API/registration inventory, actual distro mode/version/user/home/kernel/glibc/interop/mount identities and capabilities; exact proposal matched before build admission.`, `Fresh exact-commit Linux-filesystem checkout and authenticated owned Node22.22.1/npm/native-header archives; compiler/Python/tool versions; lock/build/module/helper/linked-library digests.`, `Disposable parser/LMDB/Lance/DuckDB/flock fixtures and isolated D-Bus/Secret Service with synthetic credential CRUD; logs/cleanup proofs outside fixtures. Serial provider inventory only; no live LLM work.`, `Dedicated test profiles/registrations with restored defaults; use the existing wrong-distro/user context where available or disposable explicitly authorized fixture enrollment. Do not terminate or alter the user's distribution to simulate failure. Missing-WSL failure can be exercised in an isolated host-probe fixture, with actual native unavailable/error mapping verified.`, `Exact run/case/input/output hashes, expected/observed outcomes, runner ownership and confirmed child/fixture closure; no skipped required cases. No actual host WSL values known at design time.`
- **integration** — Preserve current runtime/entry and target authority behavior on existing platforms while WSL admission is introduced.
  - Subjects: `integration: WSL guards preserve qualified Linux and macOS runtime selection`
  - Fixtures: `Existing scripts/__tests__/node-runtime-policy.test.ts, node-runtime-store.test.ts, node-runtime-bootstrap-native.test.ts, node-runtime-cli-native.test.ts, node-runtime-shell-native.test.ts, node-runtime-python-native.test.ts, node-runtime-migration-native.test.ts, node-runtime-packaging.test.ts and source-consumers-native.test.ts.`, `Existing source selected/prior/candidate/recovery fixtures and owned-runtime/CLI/MCP launch regressions; Windows IDE provisioner refusal remains until S6/S7 implement their integration.`, `Actual supported macOS runtime regression host evidence where native semantics are affected; do not label a Linux-host fixture as a Darwin native pass. Unchanged historical qualified evidence stays commit-scoped.`
- **integration** — Prove fresh/empty/stopped contexts and cross-host publication failures without mistaking errors for absence.
  - Subjects: `integration: WSL preinstall enrollment needs no daemon and retains uncertain anchors`
  - Fixtures: `Fixed authenticated bootstrap and owned-runtime fixture; no application payload/socket; legacy/nonempty/denied/one-sided anchor sentinels.`, `Fault injection at Linux reserve, host pending/active publish and read-back, two profiles with independent generations.`
- **contract** — Verify exact independent golden signed envelopes and canonical subjects; no self-referential fingerprint.
  - Subjects: `contract: WSL grants admit full isolated paths without measured policy edits`
  - Fixtures: `Separate installer/qualification/production keys/domains/floors; same payload/policy bytes, external evidence/grants excluded.`, `Wrong anchor purpose/installation/harness/namespace, changed environment/bytes, stale sequence and missing receipt-reference vectors.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `live: Windows WSL preflight records the exact supported Linux environment`, `live: WSL owned runtime builds and exercises all required native components`, `contract: WSL fingerprints distinguish stable context and exact artifact inputs`, `integration: WSL qualification evidence cannot promote production support`, `integration: WSL preinstall enrollment needs no daemon and retains uncertain anchors`, `contract: WSL grants admit full isolated paths without measured policy edits` |
| `ac2` | `contract: WSL V1 schemas preserve HLD fields and reject malformed or unknown authority`, `unit: WSL admission rejects mismatched registration user runtime and qualification`, `unit: WSL detection cannot be bypassed by removing or forging environment hints`, `integration: WSL enrollment fences concurrent and interrupted generations`, `integration: installed WSL entries refuse before fallback or startup effects`, `live: Windows WSL selection rejects wrong context and unavailable capabilities`, `integration: WSL preinstall enrollment needs no daemon and retains uncertain anchors`, `contract: WSL grants admit full isolated paths without measured policy edits` |
| `ac3` | `integration: WSL guards preserve qualified Linux and macOS runtime selection`, `integration: WSL qualification evidence cannot promote production support` |

## 8. Alternatives considered

### 8.1 a1: Immutable selection and private enrollment with role-specific codecs — **CHOSEN**

Use explicit S1 snapshots, fixed authenticated bootstrap and separate signed admission envelopes.

Preserve existing release/runtime owner and add bounded versioned selection/binding/evidence/grant codecs. Enrollment reserves an empty private anchor with recoverable generation publication; qualification uses actual guarded fixture paths and production uses distinct external activation over unchanged measured bytes. Apply all exact approved HLD r4 contracts: independent non-daemon control, isolated actual candidate execution, typed historical status/inspection, persistent-owner commit, shared wire/errors and receipt-gated delivery as relevant to this Story. No implementation or native pass is implied.

### 8.2 a2: Generated schema-first admission domain

Generate selection/enrollment/grant codecs and language assets from one declarative schema pipeline.

Keep the same approved S1 contracts and trust/role semantics, but introduce a schema code-generation toolchain for host/Linux/JVM artifacts and validation. The fixed bootstrap consumes generated codecs; enrollment and immutable production promotion still require the same native capability proofs.

**Rejected because:** Both options preserve r4 semantics. The generated-schema option introduces a new generator/bootstrap trust and output qualification surface; explicit typed codecs can reuse current trust/native boundaries and independently cross-decode the same required vectors.

## 9. References

- **[[c1]]** `convention` `AGENTS.md`
- **[[c2]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/HLD.md`
- **[[c3]]** `code` `src/shared/owned-node-runtime.ts`
- **[[c4]]** `code` `src/shared/source-routing.ts`
- **[[c5]]** `code` `scripts/linux-daemon-qualification.mjs`
- **[[c6]]** `code` `src/shared/source-installation.ts`
- **[[c7]]** `code` `src/shared/managed-release-trust.ts`
- **[[c8]]** `code` `src/shared/managed-daemon-installation.ts`
- **[[c9]]** `code` `src/bin/insrc-runtime-smoke.ts`
- **[[c10]]** `code` `scripts/node-runtime-policy.mjs`
- **[[c11]]** `doc` `docs/testing.md`
- **[[c12]]** `analyze-bundle` `S1 structural-map: six probes; source-routing and owned runtime import/profile inventory; managed path corrected in supplemental pass; graph indexed 2026-12-05.`
- **[[c13]]** `analyze-bundle` `S1 discovery: seven probes; WSL symbols/model/callers/literals/test/managed module profiles; graph and inferred-caller limits retained.`
- **[[c14]]** `analyze-bundle` `S1 signed Linux qualification capability reuse-check` — "Partial-match: Linux artifact/evidence primitives exist; Windows/WSL context binding is not established."
- **[[c15]]** `doc` `https://learn.microsoft.com/en-us/windows/wsl/basic-commands`
- **[[c16]]** `doc` `https://learn.microsoft.com/en-us/windows/win32/api/wslapi/nf-wslapi-wslgetdistributionconfiguration`
- **[[c17]]** `doc` `https://learn.microsoft.com/en-us/windows/wsl/filesystems`
- **[[c18]]** `doc` `https://learn.microsoft.com/en-us/windows/wsl/wsl-config`
- **[[c19]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/hld-self-check-2026-12-06.json`
- **[[c20]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/design-self-check-2026-12-06.json`
- **[[c21]]** `code` `scripts/daemon-ctl.sh`
- **[[c22]]** `code` `src/bin/insrc-mcp.ts`
- **[[c23]]** `code` `src/daemon/index.ts`
- **[[c24]]** `code` `src/cli/index.tsx`
- **[[c25]]** `stakeholder` `.insrc/artifacts/DEF-b96c401021db48d8.feedback.jsonl` — "Windows implementation relies on WSL being installed and available. The daemon runs within the WSL environment, hence the simulation should use WSL not direct windows filesystem."
- **[[c26]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DEF.md`
- **[[c90]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/HLD.md`
- **[[c91]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-CORRECTIONS.md`
- **[[c92]]** `analyze-bundle` `s1`
- **[[c129]]** `code` `src/shared/source-actor-client.ts`
- **[[c130]]** `code` `src/shared/ipc-client.ts`
- **[[c131]]** `code` `vscode-plugin/src/daemon/controller.ts`
- **[[c132]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGatewayService.kt`
- **[[c133]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/lifecycle/DaemonLifecycleService.kt`
- **[[c134]]** `code` `src/workflow/gates.ts`
