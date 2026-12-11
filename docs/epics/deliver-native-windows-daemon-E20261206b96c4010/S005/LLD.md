<!-- insrc:artifact LLD-b96c401021db48d8-s5 -->

# LLD: STORY-b96c401021db48d8-s5 — Install, update and recover the daemon inside WSL

## Summary

**Epic:** `deliver-native-windows-daemon`
**HLD base run:** `wf-1796558545119-j0ohty`
**HLD effective hash:** `5a34b3c69ee4...`

S5 gives Windows users installation and lifecycle controls for one verified daemon installation inside WSL. Linux remains the sole release and transaction authority, with separate source and managed delivery lanes. Updates, rollback and recovery preserve user data and running intent, while ambiguous ownership or publication stays fenced.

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

**Rollout phase:** C — backend and transactional control
**Owns:** `sc6` (Installation control and durable outcome)
**Consumes:** `sc1` (WSL environment and installation binding), `sc2` (Runtime, release provenance and qualification identity), `sc3` (Linux actor and operation lifetime), `sc4` (Host gateway and local IPC session), `sc5` (Repository identity and client path translation)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: WSL availability and exact native-profile inventory, Windows per-user enrollment/probe details, Linux runtime/native-load/build qualification and private binding storage. It defines cross-cutting environment/evidence identities used by every later Story; it does not create daemon RPC or installation transaction ownership. Own separate selection/enrollment snapshots and idempotent private anchor reservation before payload install; exact immutable subject/policy and distinct installer/qualification/activation signature codecs/verifiers. Enrollment/runtime/probe internals remain private; no S3 dependency or full controller implementation. — owns `sc1`, `sc2`
- `s2`: Kernel capability and boot/incarnation verification, Linux supervisor/subreaper behavior, gateway-versus-daemon handle distinctions and drain evidence. Its process implementation stays private; downstream code sees retained lifetime references and explicit unresolved outcomes. Own request/transaction/installation scope capabilities, persistent ownership COMMIT/receipt and interrupted handoff reconciliation. Signal/supervisor implementation remains private; S5 chooses intent/selection and transaction ordering. — owns `sc3`
- `s3`: Windows argv launch and WSL bootstrap/Unix gateway internals, control framing, peer verification and RPC/MCP/terminal transport modes. Public session semantics are shared; no client implementation or storage access belongs here. Own exact open/admit/channel/close port, mode-state admission table, shared failure/cause registry, terminal/control byte framing and generated Node/JVM vectors. S5 composes its logical command codec/handler onto S3 framing after that Story lands; S3 never imports the later S5 schema/implementation; no live daemon prerequisite on fixed control admission. — owns `sc4`
- `s4`: Canonical repository/locator verification and the full backend/provider/credential/watcher/tool workload suite on the WSL filesystem. Mapping implementations and per-tool compatibility adapters are private; consumers use the canonical location and capability reports. Qualify guarded actual backend/provider paths under isolated candidate authority, retain canonical paths and cleanup refusal; fixtures do not redefine admission or release authorization. — owns `sc5`
- `s6`: Terminal/MCP packaging and registration plus VS Code Windows/remote-host integration, context selection, file-link mapping and native user-flow evidence. It implements shared contracts and cannot own a shared transport contract needed by the independent JetBrains branch. Implement shared factory/codecs/status/query/error semantics in terminal/MCP/VS Code host adapters; explicit enrollment/setup consent, truthful delivery state and no mutation replay. No independent transport/status schema or daemon runtime on ambient Windows Node.
- `s7`: JVM process/stream adapter and packaged JetBrains discovery/control/settings/reconnect implementation. It consumes the same profile, location and transport contracts without introducing a client-owned store or release selector. Implement the same wire/status/query/error and lifetime contract in JVM/packaged assets, with off-EDT disposal and context-scoped single flight. No independent schema, release selector or unknown-absence fallback.
- `s8`: Exact artifact/environment qualification aggregation, negative/native failure matrix, compatibility signoff and the external cleanup-contract reconciliation handoff. S6/S7 private UI details are evidenced rather than adopted as shared architecture. Own separate delivery-id journal/finalizer/status/receipt, native full candidate proof, real approval snapshot and receipt-last publication. Workflow completion and delivery readiness are distinct; downstream release/cleanup owners consume published proof. No generic approval hook, BUILD payload rewrite, approval automation or production key. — owns `sc7`

## 2. Contract details

**Surface level:** internal-shared

### 2.1 `WslControlCommand`

```typescript
type WslControlCommand = 'install' | 'start' | 'status' | 'stop' | 'restart' | 'update' | 'rollback' | 'recover' | 'uninstall' | 'inspect-operation';
```

**Returns:** `WslControlCommand` — Exact HLD r4 sc6 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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
- Read-only status/inspection do not imply an application launch or mutable success; running result requires persistent COMMIT and unknown intent is omitted. Source V1 journal is preserved and extra retained operation ledger supplies history.

### 2.2 `WslMutationCommand`

```typescript
type WslMutationCommand = Exclude<WslControlCommand, 'status' | 'inspect-operation'>;
```

**Returns:** `WslMutationCommand` — Exact HLD r4 sc6 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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
- Read-only status/inspection do not imply an application launch or mutable success; running result requires persistent COMMIT and unknown intent is omitted. Source V1 journal is preserved and extra retained operation ledger supplies history.

### 2.3 `WslReleaseCoordinateV1`

```typescript
interface WslReleaseCoordinateV1 {
 readonly lane: 'source' | 'managed';
 readonly authenticatedArtifactDigest: string;
 readonly admission: WslAdmissionRefV1;
}
```

**Returns:** `WslReleaseCoordinateV1` — Exact HLD r4 sc6 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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
- Read-only status/inspection do not imply an application launch or mutable success; running result requires persistent COMMIT and unknown intent is omitted. Source V1 journal is preserved and extra retained operation ledger supplies history.

### 2.4 `WslMutationInputV1`

```typescript
type WslMutationInputV1 =
 | { readonly command: 'install' | 'update'; readonly release: WslReleaseCoordinateV1 }
 | { readonly command: 'rollback'; readonly retainedReleaseFingerprint: string }
 | { readonly command: 'start' | 'stop' | 'restart' | 'recover' | 'uninstall' };
```

**Returns:** `WslMutationInputV1` — Exact HLD r4 sc6 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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
- Read-only status/inspection do not imply an application launch or mutable success; running result requires persistent COMMIT and unknown intent is omitted. Source V1 journal is preserved and extra retained operation ledger supplies history.

### 2.5 `WslMutationRequestV1`

```typescript
interface WslMutationRequestV1 {
 readonly version: 1;
 readonly requestId: string;
 readonly binding: WslBindingV1;
 readonly operationId: string;
 readonly input: WslMutationInputV1;
}
```

**Returns:** `WslMutationRequestV1` — Exact HLD r4 sc6 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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
- Read-only status/inspection do not imply an application launch or mutable success; running result requires persistent COMMIT and unknown intent is omitted. Source V1 journal is preserved and extra retained operation ledger supplies history.

### 2.6 `WslStatusRequestV1`

```typescript
interface WslStatusRequestV1 {
 readonly version: 1;
 readonly requestId: string;
 readonly command: 'status';
 readonly context: WslContextRefV1;
}
```

**Returns:** `WslStatusRequestV1` — Exact HLD r4 sc6 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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
- Read-only status/inspection do not imply an application launch or mutable success; running result requires persistent COMMIT and unknown intent is omitted. Source V1 journal is preserved and extra retained operation ledger supplies history.

### 2.7 `WslStatusResultV1`

```typescript
type WslStatusResultV1 =
 | { readonly state: 'observed'; readonly installation: 'absent'; readonly context: WslContextRefV1; readonly observationDigest: string }
 | { readonly state: 'observed'; readonly installation: 'present'; readonly binding: WslBindingV1; readonly observedDaemon: 'running' | 'stopped'; readonly runningIntent: 'running' | 'stopped'; readonly activeReleaseFingerprint: string; readonly observationDigest: string }
 | { readonly state: 'unavailable' | 'recovery-required'; readonly context: WslContextRefV1; readonly diagnosticCode: WslGatewayFailureCode; readonly cause?: WslGatewayCause | undefined; readonly operationId?: string | undefined };
```

**Returns:** `WslStatusResultV1` — Exact HLD r4 sc6 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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
- Read-only status/inspection do not imply an application launch or mutable success; running result requires persistent COMMIT and unknown intent is omitted. Source V1 journal is preserved and extra retained operation ledger supplies history.

### 2.8 `WslControlOutcomeV1`

```typescript
interface WslControlOutcomeV1 {
 readonly version: 1;
 readonly operationId: string;
 readonly installationId: string;
 readonly bindingGeneration: number;
 readonly inputDigest: string;
 readonly command: WslMutationCommand;
 readonly state: 'succeeded' | 'refused' | 'recovery-required';
 readonly runningIntent?: 'running' | 'stopped' | undefined;
 readonly activeReleaseFingerprint?: string | undefined;
 readonly actorClosure: 'confirmed' | 'unresolved';
 readonly persistentOwnerCommitDigest?: string | undefined;
 readonly diagnostic?: { readonly code: WslGatewayFailureCode; readonly cause?: WslGatewayCause | undefined } | undefined;
 readonly durableOutcomeReference: string;
}
```

**Returns:** `WslControlOutcomeV1` — Exact HLD r4 sc6 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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
- Read-only status/inspection do not imply an application launch or mutable success; running result requires persistent COMMIT and unknown intent is omitted. Source V1 journal is preserved and extra retained operation ledger supplies history.

### 2.9 `WslInspectOperationRequestV1`

```typescript
interface WslInspectOperationRequestV1 {
 readonly version: 1;
 readonly requestId: string;
 readonly command: 'inspect-operation';
 readonly binding: WslBindingV1;
 readonly targetOperationId: string;
 readonly targetInputDigest: string;
 readonly targetBindingGeneration: number;
}
```

**Returns:** `WslInspectOperationRequestV1` — Exact HLD r4 sc6 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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
- Read-only status/inspection do not imply an application launch or mutable success; running result requires persistent COMMIT and unknown intent is omitted. Source V1 journal is preserved and extra retained operation ledger supplies history.

### 2.10 `WslOperationInspectionV1`

```typescript
type WslOperationInspectionV1 =
 | { readonly state: 'completed'; readonly outcome: WslControlOutcomeV1 }
 | { readonly state: 'pending'; readonly operationId: string; readonly inputDigest: string; readonly recoveryReference: string }
 | { readonly state: 'not-recorded'; readonly operationId: string; readonly retryPermitted: false }
 | { readonly state: 'unavailable' | 'context-mismatch' | 'input-mismatch'; readonly operationId: string; readonly retryPermitted: false };
```

**Returns:** `WslOperationInspectionV1` — Exact HLD r4 sc6 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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
- Read-only status/inspection do not imply an application launch or mutable success; running result requires persistent COMMIT and unknown intent is omitted. Source V1 journal is preserved and extra retained operation ledger supplies history.

### 2.11 `WslControlRequestV1`

```typescript
type WslControlRequestV1 = WslMutationRequestV1 | WslStatusRequestV1 | WslInspectOperationRequestV1;
```

**Returns:** `WslControlRequestV1` — Exact HLD r4 sc6 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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
- Read-only status/inspection do not imply an application launch or mutable success; running result requires persistent COMMIT and unknown intent is omitted. Source V1 journal is preserved and extra retained operation ledger supplies history.

### 2.12 `WslControlResponseV1`

```typescript
type WslControlResponseV1 =
 | { readonly version: 1; readonly requestId: string; readonly command: 'status'; readonly result: WslStatusResultV1 }
 | { readonly version: 1; readonly requestId: string; readonly command: 'inspect-operation'; readonly result: WslOperationInspectionV1 }
 | { readonly version: 1; readonly requestId: string; readonly command: WslMutationCommand; readonly result: WslControlOutcomeV1 };
```

**Returns:** `WslControlResponseV1` — Exact HLD r4 sc6 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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
- Read-only status/inspection do not imply an application launch or mutable success; running result requires persistent COMMIT and unknown intent is omitted. Source V1 journal is preserved and extra retained operation ledger supplies history.

## 3. Data model changes

### 3.1 `Lane-bound Linux installation authority` — new

Proposed src/shared/wsl-installation-control.ts implements exact sc6 request/result/status/inspection codecs and a fixed handler composed over S3 generic framed control transport. S3 does not import the later S5 schema/implementation. Verified selection+installer admits read-only status only; every mutation/operation inspection requires explicit S1 enrolled binding, even while application payload is absent. Control authenticates its fixed installer/controller executor independently of application readiness and never requires a daemon socket. Installer authority cannot grant application startup; start/update target execution separately verifies S1 qualification/production grant. The installation anchor references one immutable lane/owner identity: existing Linux source selector or a newly implemented Linux managed-bundle controller. Windows profile points to installation, never selected/prior/candidate release. Existing scripts/install-daemon-bundle.mjs main is Darwin-arm64-specific; do not call it on WSL or claim macOS managed installation is Linux support. Proposed src/daemon/wsl-bundle-installation.ts and scripts/install-wsl-daemon-bundle.mjs provide the missing Linux adapter using Linux signed manifest/archive/runtime verification, a private bounded journal and the same run-file/store-owner exclusion. Each installation has exactly one active controller; source/bundle lanes cannot both select it. Source journal V1 semantics remain unchanged. Cross-lane adoption requires a separately qualified explicit owner handoff under exclusion, otherwise lane-switch-unsupported; initial fresh source/bundle installation and ordinary same-lane updates are independent paths.

**Call sites:**
- `src/shared/source-installation.ts`
- `src/shared/source-routing.ts`
- `src/daemon/source-update-transaction.ts`
- `scripts/install-daemon-bundle.mjs`
- `src/shared/managed-daemon-installation.ts`

### 3.2 `Authoritative read-only installation status` — new

WslStatusRequestV1 is side-effect-free and correlated by requestId. Fixed trusted bootstrap/controller checks S1 verified selection or binding, canonical owned enrollment index/target namespace, exact controller/anchor/journal and current S2 observed owner state without opening LMDB/Lance. Return state observed+installation absent only after a positive safe no-payload observation (healthy empty enrolled anchor or verified intended namespace). Denied/partial/unknown legacy content, stale registration, pending enrollment/transaction, corrupt/missing expected state, unqualified executable or unverifiable owner is unavailable/recovery-required with declared diagnostic/cause, not absent. Present status includes exact selected fingerprint and separate observedDaemon/runningIntent; running requires exact retained live peer, stopped requires proved prior scope closure and consistent run-file/controller state, never a missing PID/socket alone. A changed/new candidate cannot suppress safe status/repair via independently still-trusted retained bootstrap/controller, but missing trusted authority refuses. UI isInstalled is a projection and cannot alone trigger setup.

**Call sites:**
- `src/shared/source-installation.ts`
- `src/shared/source-routing.ts`
- `src/daemon/source-update-transaction.ts`
- `scripts/install-daemon-bundle.mjs`
- `src/shared/managed-daemon-installation.ts`

### 3.3 `Verified staging, intent and persistent COMMIT` — new

Authenticate source receipt or signed Linux manifest/archive/runtime/native inventory, exact live environment/policy and target admission role before hooks/candidate execution. Stage immutable Linux releases outside live stores, with prior format/rollback/trust floors. Reserve operation identity and mutation lease before effects, capture prior exact actor, drain its descendants and prove quiescence, publish selected actor/pending ownership intent, grant startup only if prior intended running, verify readiness by retained actual peer, then join S2 persistent COMMIT/acknowledgement/durable committed receipt before terminal sc6 success. Running candidate belongs to persistent installation supervisor; request/transaction actorClosure=confirmed proves those finished scopes, not a false daemon-exited claim, and persistentOwnerCommitDigest proves running ownership. Source journal V1 and existing internal outcome-before-settle ordering remain unchanged: wrapper joins NativeSourceTransactionHost.settled with separate exact S2 native COMMIT proof and additional ledger (a void settled return may mean only child closure) before publishing sc6 success. Managed Linux adapter must deliver same observable guarantees, not call launchctl/Darwin installer. Stopped update stays stopped: verify/stage/compatibility/publish without starting merely for readiness. Rollback selects only exact retained currently trusted compatible release; no git reset, trust-floor downgrade or incompatible store reopen. Any uncertainty keeps pins/intent/fence and returns pending/recovery, not exit0 success.

**Call sites:**
- `src/daemon/source-update-transaction.ts`
- `src/daemon/source-transaction-host.ts`
- `src/shared/source-installation.ts`
- `src/shared/managed-release-trust.ts`
- `scripts/linux-daemon-qualification.mjs`

### 3.4 `Retained operation ledger and strict input identity` — new

Proposed src/shared/wsl-control-ledger.ts is explicit additional private Linux installation-owned state; do not reinterpret source journal V1 or its current last-outcome field as history. Before effects fsync a bounded reserved record keyed by installation UUID+operation UUID, origin binding generation, command and canonical semantic input SHA256. Digest includes caller-supplied authenticated release/grant coordinates and all caller semantic values; a derived recovery target belongs to the separately hashed execution decision, excludes only transient requestId/transport nonce; forbid arbitrary executable/shell/path/purge override fields. requestId correlates a transport read/reply and is never mutation dedup identity. Under exclusion same id/origin/input joins pending or returns recorded result; different digest/context refuses without effects. Write exact WslControlOutcomeV1 and hash/read-back before reply; unknown intent is omitted on refusal/recovery rather than fabricated. Retain immutable results or non-replay tombstones for installation lifetime through later operations, restart/update and default uninstall, with bounded individual records and explicit aggregate capacity admission before new mutations; no automatic age/pressure eviction. Reserve capacity exhaustion refuses before effects. Source controller settlement and side-ledger pending state reconcile after crash; absence of terminal result never authorizes another execution.

**Call sites:**
- `src/shared/source-routing.ts`
- `src/daemon/source-update-transaction.ts`
- `src/daemon/source-transaction-host.ts`

### 3.5 `Historical inspection after uncertain writes` — new

WslInspectOperationRequestV1 carries current verified binding, original targetOperationId/targetInputDigest/targetBindingGeneration and fresh requestId. The authenticated owner validates same installation and retained per-profile context history; this read does not reacquire old peer leases or signal authority. Result is completed(exact recorded outcome), pending(original operation/digest/recovery reference), not-recorded(retryPermitted:false) or unavailable/context-mismatch/input-mismatch(retryPermitted:false). A lost response followed by a newer operation must still resolve the original record/tombstone rather than compare current last outcome. Validate context/digest again on read-back; missing receipt/rotated storage/changed owner remains unprovable and never silently retries. Enrolled trusted bootstrap retains read-only status/inspection of preserved ledger after default uninstall even when executable payload/controller registration is retired. Selection-only control cannot inspect another installation. Both source and managed mutations use these same schemas; host/JVM clients never read journals or stores directly.

**Call sites:**
- `src/shared/source-routing.ts`
- `src/daemon/source-update-transaction.ts`
- `src/daemon/source-transaction-host.ts`

### 3.6 `Setup, repair and uninstall boundaries` — new

Windows-facing setup only selects/enrolls through S1 and reaches S5 Linux control through S3; it does not silently install/convert/update WSL, elevate, change distro defaults or provision host Node. Verify bounded prerequisite/storage/free-space/native evidence before source builds; missing access is unavailable. Source setup uses owned Node/npm and authenticated artifacts; launch performs no npm/build. Status can report stopped/unavailable/recovery explicitly without opening stores. When new execution is unqualified, repair/stop may use only independently still-trusted retained owner/native capabilities in the exact context; otherwise preserve unresolved state rather than execute a changed runtime. Uninstall captures/drains only this application's owned actors, verifies exact owned installation paths and retires executable installation/control registration under its owner; repositories, configuration/stores, recovery/evidence records and unrelated WSL work are retained by default. Never remove a distribution/VHDX, terminate all WSL, recursively delete stateRoot or purge user data. Native Linux/macOS installers/controllers and existing public IPC remain compatible. Preserve empty anchor, operation ledger/tombstones and exact default-uninstall outcome for later authenticated bootstrap inspection. Successful uninstall retires only executable ownership after durable result/closure; deleting controller code cannot make its final outcome unreadable. Fresh setup is positive status then explicit S1 enrollment then sc6 install; installer/control admission is never conditioned on live daemon peer or full S8 evidence. Application activation remains separately qualified/granted.

**Call sites:**
- `src/shared/source-routing.ts`
- `src/shared/owned-node-runtime.ts`
- `src/daemon/source-transaction-host.ts`
- `scripts/install-daemon-bundle.mjs`

### 3.7 `Durable A to source Q to recovery B association` — new

Private cardinalities: one installation has at most one unresolved mutation A; A has a bounded ordered list of source steps, each (ordinal, fixed name) bound to exactly one source-generated transaction Q; at most one Q is active at once. A recovery operation B belongs to that installation and captures exactly one recoveryOf(A, originalInputDigest, originBindingGeneration, Q/step list). Multiple later B records may refer to the same A, but a given B never retargets. These links are in proposed src/shared/wsl-control-ledger.ts, not source journal V1. Under the installation mutation gate, fsync A reserved before source work, including caller semantic digest/origin, prior desired intent and exact source baseline generation/head/outcome plus retained controller identity and expected launch grant. The WSL fixed control worker, retained by S2, composes LinuxSourceTransaction and its store/host in-process. Forward an optional admitted(id, guard) hook through lifecycle() to update(), preserving existing callers; update already publishes reserved Q then invokes admitted before prepare/effects. The hook fsyncs A.step→Q and its execution-decision digest before returning. Failed join throws before prepare and source rolls back; crash with only one durable record follows the explicit recovery matrix. Uninstall may have stop and retirement steps; reserve/check capacity for all bounded steps before effects. Do not call legacy runSourceControl and infer Q from its command or current last outcome. No source V1 field, public daemon method or HLD sc6 signature is changed. Managed-bundle steps use equivalent private exact transaction identities and ordering.

**Call sites:**
- `src/daemon/source-update-transaction.ts`
- `src/daemon/source-transaction-host.ts`
- `src/shared/source-routing.ts`

### 3.8 `Recovery admission, identity and lock order` — new

Canonical inputDigest hashes only caller-visible semantic request values (authenticated supplied release/grant coordinates included), excluding requestId/transport nonce. For recover, the derived target A/Q is not an invisible caller input: capture it in a separately hashed durable execution-decision record. Thus a client can compute targetInputDigest after a lost reply. Acquire installation mutation gate first, source lifecycle guard second, short private side-ledger exclusion last. Initial reservation takes installation→ledger, releases ledger, then enters source; admitted runs source→ledger. Never hold ledger while waiting for source, upgrade a read-only inspection to a mutation, or acquire installation/source under ledger exclusion. Recovery B may enter the installation gate while A is fenced only after the exact recorded controller is dead and its transaction scope closed, using retained S2 native authority; live/unknown controller refuses and retains fence. Capture the installation's sole unresolved A and recoveryOf in B before effects; no unresolved target returns a recorded refused no-op. Repeating B joins its captured target/result, never another A; using A's id for recover differs in command/digest and refuses. Existing final A outcomes remain immutable. A pending A can receive one terminal outcome after proof; B has its own outcome and a private append-only resolution association. Inspection of A never substitutes B's outcome or a newer last transaction. Repeating an already finalized B returns its historical exact result; it is not new reconciliation authority.

**Call sites:**
- `src/daemon/source-update-transaction.ts`
- `src/shared/source-installation.ts`
- `src/bin/insrc-source-control.ts`

### 3.9 `Recovery decision matrix and explicit next action` — new

Evaluate only after exact controller/scope admission and under the lock order above; source recovery cannot infer persistent running from a terminal selector decision. (a) A reserved, no Q, source active absent and baseline unchanged with controller closed: terminal A refused/not-executed; B succeeded reconciliation, unchanged selected release/intent; new explicit operation allowed. (b) Source Q reserved but callback join missing: only the unique sole no-effects reservation matching captured controller, baseline and generation may be attached as a recovery association then rolled back through source recovery; A refused/not-executed and B succeeded reconciliation. An older same-command/release outcome or ambiguous owner is insufficient: both remain recovery-required and fenced. (c) Exact Q rolled back: prove prior/restored actor closure and, if intended running, exact restored persistent COMMIT; A refused, B succeeded reconciliation. Without that proof retain recovery-required. (d) Q committed, intended stopped and every old/candidate scope closed: A succeeded stopped and B succeeded reconciliation; do not start. (e) Q committed, intended running and live exact COMMITTED supervisor proven: idempotently recover the same acknowledgement; A succeeded running and B succeeded reconciliation, no spawn. (f) Q committed but creator death closed an uncommitted candidate: preserve selected authenticated candidate and running intent, observedDaemon stopped only on complete closure/source consistency proof; A and B terminal recovery-required, never succeeded-running. With all prior/candidate/controller scopes closed, retire only the physical mutation/store-owner fence, retain pins/intent/history and allow a NEW explicit start C under current target trust/grant. C creates its own Q and acknowledgement; do not rerun A/update, alter committed source decision, or claim B restored running. Any uncertain closure/authority keeps the fence and C is refused. (g) COMMIT succeeded but ledger acknowledgement lost is case(e) only with exact native proof, otherwise recovery-required. A already final stays immutable; B records later reconciliation separately. Unknown prior intent is omitted in outcomes rather than guessed. Explicit stop may establish a new desired-stopped intent through its own admitted operation after safe closure. Status always separates selected release, desired intent and observed owner. Routine update must refuse unresolved intended-running/observed-stopped divergence, not inherit source wasRunning=false and silently discard intent; explicit recover/start/stop decides it. The same classification applies to the new managed lane's corresponding terminal/COMMIT window.

**Call sites:**
- `src/daemon/source-update-transaction.ts`
- `src/daemon/source-transaction-host.ts`
- `src/shared/source-actor-client.ts`
- `src/native/source-actor/main.c`

## 4. Diagrams

- [Sequence diagram](docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S005/sequence-diagram.html)

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc6` | implements | Implement the exact approved HLD r4 sc6 within this Story; details below specify its producer behavior. No sibling contract or implementation is adopted. |
| `sc1` | consumes | Consume the exact approved HLD r4 sc1 without redefining its owner. Role/mode admission, context snapshots, scopes, wire/status/query and grant policy remain those of the owning Story; do not infer implementation from its draft. |
| `sc2` | consumes | Consume the exact approved HLD r4 sc2 without redefining its owner. Role/mode admission, context snapshots, scopes, wire/status/query and grant policy remain those of the owning Story; do not infer implementation from its draft. |
| `sc3` | consumes | Consume the exact approved HLD r4 sc3 without redefining its owner. Role/mode admission, context snapshots, scopes, wire/status/query and grant policy remain those of the owning Story; do not infer implementation from its draft. |
| `sc4` | consumes | Consume the exact approved HLD r4 sc4 without redefining its owner. Role/mode admission, context snapshots, scopes, wire/status/query and grant policy remain those of the owning Story; do not infer implementation from its draft. |
| `sc5` | consumes | Consume the exact approved HLD r4 sc5 without redefining its owner. Role/mode admission, context snapshots, scopes, wire/status/query and grant policy remain those of the owning Story; do not infer implementation from its draft. |

## 6. Error paths

**Error cases**

- **Native environment or required capability is unavailable** (recoverable)
  - Detection: S1 live observation/policy, required native probe or exact case inventory reports unavailable/failed/mismatched context.
  - Response: Refuse the affected operation, preserve state/evidence and report unavailable. Do not switch distro/user/runtime or count skipped native cases as passed.
  - User impact: The selected environment needs explicit repair/qualification; unrelated work and data stay intact.
- **Artifact, lane, target, trust floor or compatibility proof is invalid** (recoverable)
  - Detection: Existing source/Linux manifest/channel/signature/archive/runtime/native/ordered-format verification or lane-owner binding fails.
  - Response: Refuse before hooks/candidate execution/cutover. Keep prior release/data/intent and do not borrow Darwin or ambient runtime authority.
  - User impact: Wrong or stale releases cannot activate.
- **Concurrent mutation or interrupted publication is observed** (recoverable)
  - Detection: Linux mutation/run-file guard, operation-input digest, active journal or fsync/rename/read-back state conflicts or is uncertain.
  - Response: Return refused or recovery-required with same operation/journal reference; inspect before retry, preserve pins and fences.
  - User impact: No second store owner or duplicate install/update effects.
- **Original/candidate/descendant exit or readiness is unproved** (recoverable)
  - Detection: Retained S2 actor handles, child proof, peer readiness or source transaction step checks fail.
  - Response: Keep unresolved ownership and prohibit store grant/selector completion; safe rollback only after exact closure and current compatibility proof.
  - User impact: No rollback into incompatible live stores or false success.
- **Reply is lost or differs from durable Linux outcome** (recoverable)
  - Detection: Host sc4 requestWritten or close status is uncertain; outcome id/input/context/revision/content does not match owner journal.
  - Response: Inspect the durable outcome through verified current owner; never accept exit0/raw stdout as authority or replay a mutation.
  - User impact: User sees the actual result/recovery requirement.
- **Uninstall path or retained state is not exclusively owned** (recoverable)
  - Detection: Opened path identity/lane/install checks, active actors/claims or unknown descendants prevent exact owned retirement.
  - Response: Refuse/retain state; never rm stateRoot, purge user data, remove VHDX/distribution or kill unrelated work.
  - User impact: Uninstall preserves repositories, stores, credentials and recovery evidence.
- **Status cannot positively prove absence or daemon state** (recoverable)
  - Detection: Fixed namespace/anchor/journal/retained actor/peer checks are denied, partial, changed or unresolved.
  - Response: Return typed unavailable/recovery-required with declared diagnostic and original operation where known, not observed absent/stopped. Preserve state and ask explicit recovery through authenticated owner.
  - User impact: IDE setup/start cannot run based on false absence or intent alone.
- **Historical outcome or commit proof cannot be reconciled** (recoverable)
  - Detection: Operation UUID/input/origin/history, fsync read-back or native persistent COMMIT receipt is missing/mismatched.
  - Response: Retain pending/tombstone/fence and return exact inspection/recovery result; retryPermitted is false for missing/unknown results. No mutation replay or fabricated runningIntent.
  - User impact: Completed effects are not repeated and uncertain ownership remains visible.
- **Source decision/side ledger/native acknowledgement disagree after interruption** (recoverable)
  - Detection: Read exact A→Q join, source generation/head/active state, captured controller closure, S2 COMMIT and closure receipts under ordered guards.
  - Response: Apply the explicit recovery matrix. Never join an older matching command or infer running from settled. B records recoveryOf before effects, preserves final A history and refuses unresolved authority. Proved-closed uncommitted candidate leaves A/B recovery-required and allows only new explicit start after fence retirement.
  - User impact: Historical lookup remains truthful and no update is replayed to repair an uncertain reply.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Control command inputs | Use exact HLD r4 WslControlRequestV1/ResponseV1 and strict tagged semantic validation. Selection allows status only; all mutations require S1 enrollment; status and inspect-operation are distinct read-only schemas/results. Validate requestId separately from operation id/input/origin generation and preserve source journal V1. |
| Update while previously stopped | Verify/stage/publish outcome but retain stopped intent; do not start for readiness as an unintended service. |
| Repeated same operation ID | Same command/input digest joins recorded outcome; different input refuses. |
| Source-to-bundle or bundle-to-source request | Only explicit independently qualified Linux owner handoff may adopt; otherwise lane-switch-unsupported, without a second selector. |
| Qualification-only build/key | Actual guarded packaged install/application workloads are allowed only in the signed qualification installation/fixture namespace. No public activation, production anchor, user stores or production key authority is borrowed. |
| Old mutation response lost, then newer mutation completes | Inspect original id/input/origin generation from retained ledger/tombstone; never substitute last outcome or permit retry from not-recorded/unavailable. |
| Host closes after successful running start/update | Request actor closure and persistent COMMIT are distinct. Retain running daemon supervisor; status stays observed running with running intent until explicit stop. |
| Recover B after source committed but creator death closes candidate before COMMIT | A/B recovery-required; selected candidate retained; intended running / observed stopped on exact closure. No automatic restart. Physical fence retires only on complete proof; new explicit start C has new id/Q/grant and may restore running. |
| Recover B retried after later operation C | Return exact historical B, linked to original A/Q; inspect A and C separately. Never target C or rewrite A. Caller can compute B input digest without knowing derived A. |

**Invariants to preserve**

- The daemon owns stores; existing IPC methods/payloads and human workflow approval semantics remain authoritative. [[c1]]
- Only the Story's approved HLD contracts are implemented; sibling designs and native support remain separate gates. [[c2]]
- Existing Linux source journal, retained actor/store grant and ordered compatibility/trust floors remain authoritative; Darwin managed controller stays Darwin-specific. [[c3]]
- Apply approved HLD r4 role/mode/scoped ownership and shared schema boundaries. Installer control is not application authority; lifecycle completion is not published delivery. Native evidence remains unverified and no WSL destructive cleanup is enabled. [[c90]]

## 7. Test strategy

**Test framework:** `Existing node:test + node:assert/strict *.test.ts and the owned npm test coordinator under Node22.22.1+ within22.x. Native cases run in the actual Windows VM/WSL context, with backend/pressure/interruption fixtures on the WSL Linux filesystem; missing access/cases are unavailable, never pass.`

**Test levels**

- **contract** — Strict command/input digest/lane/context schemas, idempotency and no arbitrary exec fields.
  - Subjects: `contract: WSL control inputs and durable outcomes bind one operation`
  - Fixtures: `Golden source/bundle/control cases; duplicate operation ID with changed input; unknown version and requestWritten outcomes.`
- **integration** — Prove one lane owner, authenticated artifact before hooks, durable startup grant/readiness and no Darwin/ambient fallback.
  - Subjects: `integration: WSL source and bundle controllers share exclusive installation admission`
  - Fixtures: `Isolated signed source/Linux bundle fixtures with separate qualification/production keys and actual run-file/store-open sentinels.`
- **integration** — Inject every durable cutover/actor/publication boundary for running/stopped, concurrent, prior/candidate and unknown outcomes.
  - Subjects: `integration: WSL update rollback and recovery preserve state and intent`
  - Fixtures: `Real private journals/fsync/rename failures; retained compatible/incompatible release pairs, actual S2 child closure and output hashes.`
- **live** — Actual install/start/status/stop/restart/update/retained rollback/recover/uninstall in both delivered lanes.
  - Subjects: `live: Windows WSL source and managed delivery lifecycle matrix`
  - Fixtures: `Exact native WSL environment, authenticated owned runtimes/artifacts, clean isolated source/bundle installs, independent stores/data/unrelated-work witnesses.`
- **integration** — Test path substitution, unresolved actors/claims and data preservation with no distro/VHDX/global shutdown.
  - Subjects: `integration: WSL uninstall retires only owned application content`
  - Fixtures: `Disposable installation plus user repo/store/config/evidence and unrelated process sentinel; assert exact owned retirement only.`
- **integration** — Run current runtime/selector/source transaction/bundle signature/rollback floor/writable-format regressions.
  - Subjects: `integration: WSL delivery preserves existing Linux and macOS trust and recovery`
  - Fixtures: `Existing source/managed platform evidence with affected native semantics actually tested and WSL trust isolation explicit.`
- **contract** — Verify exact producer/Node/JVM tagged schemas, not boolean installed projections.
  - Subjects: `contract: WSL status and historical inspection cross-decode truthful states`
  - Fixtures: `Independent absent/present-running/present-stopped/unavailable/recovery and pending/completed/not-recorded/mismatch vectors; wrong context, omitted unknown intent, diagnostic codes and stale result correlation.`
- **integration** — Prove durable dedup/inspection retention and no replay under missing/mismatched receipts.
  - Subjects: `integration: WSL operation lookup survives later mutation restart and uninstall`
  - Fixtures: `Source and managed controllers with two accepted operations; lost first reply, restart, default uninstall, retained tombstone/capacity limit and independent effect counter.`, `Same id/different digest/origin, publication/COMMIT fault boundaries; no direct host store access.`
- **integration** — Prove source settle bridge and new managed path keep running daemon after request EOF while stopped intent never starts.
  - Subjects: `integration: WSL running ownership commits before control success`
  - Fixtures: `Actual retained native scope/COMMIT fixture, current source journal V1 serializer and separate ledger; inject crashes around existing source outcome, settle/COMMIT, sc6 outcome and reply.`
- **integration** — Prove exact A.step→Q and capacity/lock ordering for update and lifecycle; older same-command outcome cannot correlate.
  - Subjects: `integration: WSL source admission durably joins caller operation before effects`
  - Fixtures: `Crash A reservation before Q; Q reserved before callback; callback before/after fsync; failed callback before prepare; capture unique controller and baseline.`, `Assert matrix(a)/(b), no effects before join, no ledger→source lock upgrade, explicit recovery association and ambiguous orphan fence; include bounded uninstall multi-step.`
- **integration** — B captures sole unresolved A once, records own result, and preserves final history without retarget/replay.
  - Subjects: `integration: WSL recovery preserves original and recovery operation identities`
  - Fixtures: `Lost reply, later mutation, repeated B and new B; A id reused with recover must refuse; semantic digest excludes derived target.`, `Live/unknown controller refuses; Q rolled-back restored-running requires exact restored COMMIT; Q committed stopped stays stopped; inspect A/B independently.`
- **integration** — Prove all COMMIT-window classifications and allowed next action for source and managed lanes.
  - Subjects: `integration: WSL committed source without native owner requires explicit fresh start`
  - Fixtures: `Q committed before native COMMIT, creator death and complete closure => A/B recovery-required, selected unchanged, intended running/observed stopped, no auto spawn.`, `Unknown closure retains fence and refuses C. Complete closure/source consistency retires physical fence only; new explicit C/start gets new Q and current grant.`, `Native COMMIT success/lost ack => same exact owner receipt, A succeeded-running/B reconciled, zero duplicate spawn. Routine update cannot silently adopt stopped observation as desired intent.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `contract: WSL control inputs and durable outcomes bind one operation`, `integration: WSL source and bundle controllers share exclusive installation admission`, `live: Windows WSL source and managed delivery lifecycle matrix`, `contract: WSL status and historical inspection cross-decode truthful states`, `integration: WSL operation lookup survives later mutation restart and uninstall`, `integration: WSL running ownership commits before control success`, `integration: WSL source admission durably joins caller operation before effects` |
| `ac2` | `integration: WSL update rollback and recovery preserve state and intent`, `live: Windows WSL source and managed delivery lifecycle matrix`, `integration: WSL operation lookup survives later mutation restart and uninstall`, `integration: WSL running ownership commits before control success`, `integration: WSL source admission durably joins caller operation before effects`, `integration: WSL recovery preserves original and recovery operation identities`, `integration: WSL committed source without native owner requires explicit fresh start` |
| `ac3` | `contract: WSL control inputs and durable outcomes bind one operation`, `integration: WSL update rollback and recovery preserve state and intent`, `live: Windows WSL source and managed delivery lifecycle matrix`, `contract: WSL status and historical inspection cross-decode truthful states`, `integration: WSL operation lookup survives later mutation restart and uninstall`, `integration: WSL running ownership commits before control success`, `integration: WSL source admission durably joins caller operation before effects`, `integration: WSL recovery preserves original and recovery operation identities`, `integration: WSL committed source without native owner requires explicit fresh start` |
| `ac4` | `integration: WSL source and bundle controllers share exclusive installation admission`, `live: Windows WSL source and managed delivery lifecycle matrix`, `integration: WSL delivery preserves existing Linux and macOS trust and recovery`, `contract: WSL status and historical inspection cross-decode truthful states`, `integration: WSL source admission durably joins caller operation before effects`, `integration: WSL committed source without native owner requires explicit fresh start` |
| `ac5` | `live: Windows WSL source and managed delivery lifecycle matrix`, `integration: WSL uninstall retires only owned application content`, `integration: WSL operation lookup survives later mutation restart and uninstall`, `integration: WSL recovery preserves original and recovery operation identities` |
| `ac6` | `integration: WSL delivery preserves existing Linux and macOS trust and recovery`, `integration: WSL running ownership commits before control success`, `integration: WSL committed source without native owner requires explicit fresh start` |

## 8. Alternatives considered

### 8.1 a1: Lane-bound Linux controller routing — **CHOSEN**

Bind each installation to one authenticated Linux source or managed-lane owner; Windows profiles route only.

Reuse existing Linux source journal/controller and qualification floors for source delivery. Implement the Linux managed bundle owner adapter only where the current bundle tooling is Darwin-specific, preserving exact Linux manifest/trust/runtime checks. A private immutable lane binding prevents dual selector ownership; cross-lane replacement requires an explicitly qualified owner handoff or refuses. Apply all exact approved HLD r4 contracts: independent non-daemon control, isolated actual candidate execution, typed historical status/inspection, persistent-owner commit, shared wire/errors and receipt-gated delivery as relevant to this Story. No implementation or native pass is implied.

### 8.2 a2: New unified WSL delivery journal

Represent source and bundle variants in a new WSL-specific Linux journal while preserving current controllers as engines.

Keep sc6 and sole Linux authority, but create a versioned WSL journal that owns tagged source/bundle selection and delegates platform effects to existing source and new Linux bundle adapters. Existing owners must hand off under run-file exclusion before adoption.

**Rejected because:** A unified tagged selector journal adds owner-adoption/format compatibility work. Choose existing source journal V1 plus distinct managed adapter and a narrow additional operation history ledger, preserving current source recovery semantics and one owner.

## 9. References

- **[[c1]]** `convention` `AGENTS.md`
- **[[c2]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/HLD.md`
- **[[c3]]** `code` `src/daemon/source-update-transaction.ts`
- **[[c4]]** `code` `src/daemon/source-transaction-host.ts`
- **[[c5]]** `code` `src/shared/source-installation.ts`
- **[[c6]]** `code` `src/shared/source-routing.ts`
- **[[c7]]** `code` `src/shared/owned-node-runtime.ts`
- **[[c8]]** `code` `scripts/install-daemon-bundle.mjs`
- **[[c9]]** `code` `scripts/linux-daemon-qualification.mjs`
- **[[c10]]** `code` `src/shared/managed-release-trust.ts`
- **[[c11]]** `code` `src/shared/managed-daemon-installation.ts`
- **[[c12]]** `analyze-bundle` `Design-all-first s5 analyzer discovery` — "S4/S5 analyzer profiles LinuxSourceTransaction/SourceTransactionHost and source-routing;4 inferred runSourceControl callers cover CLI start/stop/restart/update. Current source confirms retained actor "
- **[[c13]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S005/evidence/design-self-check-2026-12-06.json`
- **[[c14]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DEF.md`
- **[[c15]]** `doc` `docs/testing.md`
- **[[c90]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/HLD.md`
- **[[c91]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-CORRECTIONS.md`
- **[[c92]]** `analyze-bundle` `s1`
- **[[c118]]** `code` `src/shared/source-actor-client.ts`
- **[[c119]]** `code` `src/shared/ipc-client.ts`
- **[[c120]]** `code` `vscode-plugin/src/daemon/controller.ts`
- **[[c121]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGatewayService.kt`
- **[[c122]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/lifecycle/DaemonLifecycleService.kt`
- **[[c123]]** `code` `src/workflow/gates.ts`
- **[[c124]]** `code` `src/native/source-actor/main.c`
- **[[c125]]** `code` `src/bin/insrc-source-control.ts`
- **[[c126]]** `code` `src/workflow/artifact-core/store.ts`
- **[[c127]]** `code` `src/workflow/artifact-core/lifecycle-service.ts`
- **[[c128]]** `code` `src/workflow/artifact-core/write-authority.ts`
- **[[c129]]** `code` `src/daemon/threads/artifact-write-authority.ts`
- **[[c130]]** `code` `src/daemon/lifecycle-registry.ts`
- **[[c131]]** `code` `scripts/linux-daemon-signing-ledger.mjs`
