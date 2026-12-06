<!-- insrc:artifact LLD-b96c401021db48d8-s3 -->

# LLD: STORY-b96c401021db48d8-s3 — Reach the WSL daemon through authenticated local access

## Summary

**Epic:** `deliver-native-windows-daemon`
**HLD base run:** `wf-1796558545119-j0ohty`
**HLD effective hash:** `5a34b3c69ee4...`

S3 supplies one strict shared gateway/session port for Node and JVM clients. Authenticated control can inspect/install/recover without a daemon, while application traffic verifies its actual Linux peer and grant. Bounded framing, mode-specific terminal/control schemas, typed errors and scope-aware closure preserve existing IPC and persistent ownership.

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

**Rollout phase:** B — retained lifetimes and transport
**Owns:** `sc4` (Host gateway and local IPC session)
**Consumes:** `sc1` (WSL environment and installation binding), `sc2` (Runtime, release provenance and qualification identity), `sc3` (Linux actor and operation lifetime)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: WSL availability and exact native-profile inventory, Windows per-user enrollment/probe details, Linux runtime/native-load/build qualification and private binding storage. It defines cross-cutting environment/evidence identities used by every later Story; it does not create daemon RPC or installation transaction ownership. Own separate selection/enrollment snapshots and idempotent private anchor reservation before payload install; exact immutable subject/policy and distinct installer/qualification/activation signature codecs/verifiers. Enrollment/runtime/probe internals remain private; no S3 dependency or full controller implementation. — owns `sc1`, `sc2`
- `s2`: Kernel capability and boot/incarnation verification, Linux supervisor/subreaper behavior, gateway-versus-daemon handle distinctions and drain evidence. Its process implementation stays private; downstream code sees retained lifetime references and explicit unresolved outcomes. Own request/transaction/installation scope capabilities, persistent ownership COMMIT/receipt and interrupted handoff reconciliation. Signal/supervisor implementation remains private; S5 chooses intent/selection and transaction ordering. — owns `sc3`
- `s4`: Canonical repository/locator verification and the full backend/provider/credential/watcher/tool workload suite on the WSL filesystem. Mapping implementations and per-tool compatibility adapters are private; consumers use the canonical location and capability reports. Qualify guarded actual backend/provider paths under isolated candidate authority, retain canonical paths and cleanup refusal; fixtures do not redefine admission or release authorization. — owns `sc5`
- `s5`: Authenticated source/managed installer routing, transactional activation/update/rollback/recovery, Windows-facing setup wrappers and exact durable outcome decoding. The Linux journal implementation remains private and host clients cannot become a second release authority. Own authoritative status/inspect-operation producer, operation-id ledger/tombstones, exact input digest and source/managed transaction integration including commit-before-success. New Linux managed activation and WSL promotion adapter are explicit delivery work; operation ledger internals and signing/release invocation remain private. — owns `sc6`
- `s6`: Terminal/MCP packaging and registration plus VS Code Windows/remote-host integration, context selection, file-link mapping and native user-flow evidence. It implements shared contracts and cannot own a shared transport contract needed by the independent JetBrains branch. Implement shared factory/codecs/status/query/error semantics in terminal/MCP/VS Code host adapters; explicit enrollment/setup consent, truthful delivery state and no mutation replay. No independent transport/status schema or daemon runtime on ambient Windows Node.
- `s7`: JVM process/stream adapter and packaged JetBrains discovery/control/settings/reconnect implementation. It consumes the same profile, location and transport contracts without introducing a client-owned store or release selector. Implement the same wire/status/query/error and lifetime contract in JVM/packaged assets, with off-EDT disposal and context-scoped single flight. No independent schema, release selector or unknown-absence fallback.
- `s8`: Exact artifact/environment qualification aggregation, negative/native failure matrix, compatibility signoff and the external cleanup-contract reconciliation handoff. S6/S7 private UI details are evidenced rather than adopted as shared architecture. Own separate delivery-id journal/finalizer/status/receipt, native full candidate proof, real approval snapshot and receipt-last publication. Workflow completion and delivery readiness are distinct; downstream release/cleanup owners consume published proof. No generic approval hook, BUILD payload rewrite, approval automation or production key. — owns `sc7`

## 2. Contract details

**Surface level:** internal-shared

### 2.1 `WslGatewayMode`

```typescript
type WslGatewayMode = 'rpc' | 'mcp' | 'terminal' | 'control';
```

**Returns:** `WslGatewayMode` — Exact HLD r4 sc4 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

**Errors:**
- `upgrade-required` when Strict codec or required capability/version validation refuses before affected dispatch.
- `wrong-context` when Independent live selection/binding/UID/boot observation differs; no default-context fallback.
- `unqualified` when The requested admission role lacks authenticated matching runtime/artifact/grant or safe storage.

**Preconditions:**
- Apply the approved HLD r4 role/mode/state admission rule; installer or selection bootstrap is distinct from application execution and needs no live daemon.
- For enrolled work require current exact binding; a pre-enrollment bootstrap instead retains verified selection/UID/boot and cannot open stores.
- Prerequisite Story designs are not implemented capabilities; native baseline and relevant proving cases remain later build gates.
- Selection-control and enrolled control use fixed installer/controller authority without a daemon peer; RPC checks retained daemon before hello, and MCP/terminal check every later protected daemon IPC. S5 composes logical control codec over S3 transport.

**Postconditions:**
- Preserve exact shared fields/versions and ownership; never invent a client-owned schema.
- Unknown, unavailable or possibly-written state cannot become absent, running success, replay permission or public qualification.

### 2.2 `WslGatewayFailureCode`

```typescript
type WslGatewayFailureCode =
 | 'wsl-unavailable' | 'wrong-context' | 'unqualified' | 'upgrade-required'
 | 'disconnected' | 'ownership-unresolved' | 'terminal-required'
 | 'protocol-invalid' | 'recovery-required' | 'busy' | 'installation-absent';
```

**Returns:** `WslGatewayFailureCode` — Exact HLD r4 sc4 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

**Errors:**
- `upgrade-required` when Strict codec or required capability/version validation refuses before affected dispatch.
- `wrong-context` when Independent live selection/binding/UID/boot observation differs; no default-context fallback.
- `unqualified` when The requested admission role lacks authenticated matching runtime/artifact/grant or safe storage.

**Preconditions:**
- Apply the approved HLD r4 role/mode/state admission rule; installer or selection bootstrap is distinct from application execution and needs no live daemon.
- For enrolled work require current exact binding; a pre-enrollment bootstrap instead retains verified selection/UID/boot and cannot open stores.
- Prerequisite Story designs are not implemented capabilities; native baseline and relevant proving cases remain later build gates.
- Selection-control and enrolled control use fixed installer/controller authority without a daemon peer; RPC checks retained daemon before hello, and MCP/terminal check every later protected daemon IPC. S5 composes logical control codec over S3 transport.

**Postconditions:**
- Preserve exact shared fields/versions and ownership; never invent a client-owned schema.
- Unknown, unavailable or possibly-written state cannot become absent, running success, replay permission or public qualification.

### 2.3 `WslGatewayCause`

```typescript
type WslGatewayCause =
 | 'version-unsupported' | 'unsafe-storage' | 'runtime-mismatch'
 | 'peer-mismatch' | 'grant-invalid' | 'frame-invalid' | 'capability-missing'
 | 'context-changed' | 'transaction-pending' | 'lane-switch-unsupported'
 | 'terminal-unavailable' | 'deadline' | 'end-of-stream';
```

**Returns:** `WslGatewayCause` — Exact HLD r4 sc4 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

**Errors:**
- `upgrade-required` when Strict codec or required capability/version validation refuses before affected dispatch.
- `wrong-context` when Independent live selection/binding/UID/boot observation differs; no default-context fallback.
- `unqualified` when The requested admission role lacks authenticated matching runtime/artifact/grant or safe storage.

**Preconditions:**
- Apply the approved HLD r4 role/mode/state admission rule; installer or selection bootstrap is distinct from application execution and needs no live daemon.
- For enrolled work require current exact binding; a pre-enrollment bootstrap instead retains verified selection/UID/boot and cannot open stores.
- Prerequisite Story designs are not implemented capabilities; native baseline and relevant proving cases remain later build gates.
- Selection-control and enrolled control use fixed installer/controller authority without a daemon peer; RPC checks retained daemon before hello, and MCP/terminal check every later protected daemon IPC. S5 composes logical control codec over S3 transport.

**Postconditions:**
- Preserve exact shared fields/versions and ownership; never invent a client-owned schema.
- Unknown, unavailable or possibly-written state cannot become absent, running success, replay permission or public qualification.

### 2.4 `WslOpenRequestV1`

```typescript
interface WslOpenRequestV1 {
 readonly version: 1;
 readonly requestNonce: string;
 readonly context: WslContextRefV1;
 readonly mode: WslGatewayMode;
 readonly admission: WslAdmissionRefV1;
 readonly requiredCapabilities: readonly string[];
}
```

**Returns:** `WslOpenRequestV1` — Exact HLD r4 sc4 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

**Errors:**
- `upgrade-required` when Strict codec or required capability/version validation refuses before affected dispatch.
- `wrong-context` when Independent live selection/binding/UID/boot observation differs; no default-context fallback.
- `unqualified` when The requested admission role lacks authenticated matching runtime/artifact/grant or safe storage.

**Preconditions:**
- Apply the approved HLD r4 role/mode/state admission rule; installer or selection bootstrap is distinct from application execution and needs no live daemon.
- For enrolled work require current exact binding; a pre-enrollment bootstrap instead retains verified selection/UID/boot and cannot open stores.
- Prerequisite Story designs are not implemented capabilities; native baseline and relevant proving cases remain later build gates.
- Selection-control and enrolled control use fixed installer/controller authority without a daemon peer; RPC checks retained daemon before hello, and MCP/terminal check every later protected daemon IPC. S5 composes logical control codec over S3 transport.

**Postconditions:**
- Preserve exact shared fields/versions and ownership; never invent a client-owned schema.
- Unknown, unavailable or possibly-written state cannot become absent, running success, replay permission or public qualification.

### 2.5 `WslGatewayHelloV1`

```typescript
interface WslGatewayHelloV1 {
 readonly version: 1;
 readonly requestNonce: string;
 readonly context: WslContextRefV1;
 readonly linuxUid: number;
 readonly bootId: string;
 readonly executorFingerprint: string;
 readonly mode: WslGatewayMode;
 readonly authority: 'installer' | 'controller' | 'application';
 readonly capabilities: readonly string[];
}
```

**Returns:** `WslGatewayHelloV1` — Exact HLD r4 sc4 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

**Errors:**
- `upgrade-required` when Strict codec or required capability/version validation refuses before affected dispatch.
- `wrong-context` when Independent live selection/binding/UID/boot observation differs; no default-context fallback.
- `unqualified` when The requested admission role lacks authenticated matching runtime/artifact/grant or safe storage.

**Preconditions:**
- Apply the approved HLD r4 role/mode/state admission rule; installer or selection bootstrap is distinct from application execution and needs no live daemon.
- For enrolled work require current exact binding; a pre-enrollment bootstrap instead retains verified selection/UID/boot and cannot open stores.
- Prerequisite Story designs are not implemented capabilities; native baseline and relevant proving cases remain later build gates.
- Selection-control and enrolled control use fixed installer/controller authority without a daemon peer; RPC checks retained daemon before hello, and MCP/terminal check every later protected daemon IPC. S5 composes logical control codec over S3 transport.

**Postconditions:**
- Preserve exact shared fields/versions and ownership; never invent a client-owned schema.
- Unknown, unavailable or possibly-written state cannot become absent, running success, replay permission or public qualification.

### 2.6 `WslGatewayFailureV1`

```typescript
interface WslGatewayFailureV1 {
 readonly version: 1;
 readonly code: WslGatewayFailureCode;
 readonly cause?: WslGatewayCause | undefined;
 readonly requestWritten: boolean;
 readonly operationId?: string | undefined;
}
```

**Returns:** `WslGatewayFailureV1` — Exact HLD r4 sc4 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

**Errors:**
- `upgrade-required` when Strict codec or required capability/version validation refuses before affected dispatch.
- `wrong-context` when Independent live selection/binding/UID/boot observation differs; no default-context fallback.
- `unqualified` when The requested admission role lacks authenticated matching runtime/artifact/grant or safe storage.

**Preconditions:**
- Apply the approved HLD r4 role/mode/state admission rule; installer or selection bootstrap is distinct from application execution and needs no live daemon.
- For enrolled work require current exact binding; a pre-enrollment bootstrap instead retains verified selection/UID/boot and cannot open stores.
- Prerequisite Story designs are not implemented capabilities; native baseline and relevant proving cases remain later build gates.
- Selection-control and enrolled control use fixed installer/controller authority without a daemon peer; RPC checks retained daemon before hello, and MCP/terminal check every later protected daemon IPC. S5 composes logical control codec over S3 transport.

**Postconditions:**
- Preserve exact shared fields/versions and ownership; never invent a client-owned schema.
- Unknown, unavailable or possibly-written state cannot become absent, running success, replay permission or public qualification.

### 2.7 `WslGatewayError`

```typescript
interface WslGatewayError extends Error {
 readonly failure: WslGatewayFailureV1;
}
```

**Returns:** `WslGatewayError` — Exact HLD r4 sc4 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

**Errors:**
- `upgrade-required` when Strict codec or required capability/version validation refuses before affected dispatch.
- `wrong-context` when Independent live selection/binding/UID/boot observation differs; no default-context fallback.
- `unqualified` when The requested admission role lacks authenticated matching runtime/artifact/grant or safe storage.

**Preconditions:**
- Apply the approved HLD r4 role/mode/state admission rule; installer or selection bootstrap is distinct from application execution and needs no live daemon.
- For enrolled work require current exact binding; a pre-enrollment bootstrap instead retains verified selection/UID/boot and cannot open stores.
- Prerequisite Story designs are not implemented capabilities; native baseline and relevant proving cases remain later build gates.
- Selection-control and enrolled control use fixed installer/controller authority without a daemon peer; RPC checks retained daemon before hello, and MCP/terminal check every later protected daemon IPC. S5 composes logical control codec over S3 transport.

**Postconditions:**
- Preserve exact shared fields/versions and ownership; never invent a client-owned schema.
- Unknown, unavailable or possibly-written state cannot become absent, running success, replay permission or public qualification.

### 2.8 `WslAdmissionFrameV1`

```typescript
type WslAdmissionFrameV1 =
 | { readonly kind: 'hello'; readonly hello: WslGatewayHelloV1 }
 | { readonly kind: 'failure'; readonly failure: WslGatewayFailureV1 };
```

**Returns:** `WslAdmissionFrameV1` — Exact HLD r4 sc4 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

**Errors:**
- `upgrade-required` when Strict codec or required capability/version validation refuses before affected dispatch.
- `wrong-context` when Independent live selection/binding/UID/boot observation differs; no default-context fallback.
- `unqualified` when The requested admission role lacks authenticated matching runtime/artifact/grant or safe storage.

**Preconditions:**
- Apply the approved HLD r4 role/mode/state admission rule; installer or selection bootstrap is distinct from application execution and needs no live daemon.
- For enrolled work require current exact binding; a pre-enrollment bootstrap instead retains verified selection/UID/boot and cannot open stores.
- Prerequisite Story designs are not implemented capabilities; native baseline and relevant proving cases remain later build gates.
- Selection-control and enrolled control use fixed installer/controller authority without a daemon peer; RPC checks retained daemon before hello, and MCP/terminal check every later protected daemon IPC. S5 composes logical control codec over S3 transport.

**Postconditions:**
- Preserve exact shared fields/versions and ownership; never invent a client-owned schema.
- Unknown, unavailable or possibly-written state cannot become absent, running success, replay permission or public qualification.

### 2.9 `WslTerminalFrameV1`

```typescript
type WslTerminalFrameV1 =
 | { readonly version: 1; readonly kind: 'data'; readonly bytesBase64: string }
 | { readonly version: 1; readonly kind: 'resize'; readonly columns: number; readonly rows: number }
 | { readonly version: 1; readonly kind: 'signal'; readonly signal: 'SIGINT' | 'SIGTERM' }
 | { readonly version: 1; readonly kind: 'eof' }
 | { readonly version: 1; readonly kind: 'exit'; readonly exitCode: number | null; readonly signalNumber: number | null };
```

**Returns:** `WslTerminalFrameV1` — Exact HLD r4 sc4 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

**Errors:**
- `upgrade-required` when Strict codec or required capability/version validation refuses before affected dispatch.
- `wrong-context` when Independent live selection/binding/UID/boot observation differs; no default-context fallback.
- `unqualified` when The requested admission role lacks authenticated matching runtime/artifact/grant or safe storage.

**Preconditions:**
- Apply the approved HLD r4 role/mode/state admission rule; installer or selection bootstrap is distinct from application execution and needs no live daemon.
- For enrolled work require current exact binding; a pre-enrollment bootstrap instead retains verified selection/UID/boot and cannot open stores.
- Prerequisite Story designs are not implemented capabilities; native baseline and relevant proving cases remain later build gates.
- Selection-control and enrolled control use fixed installer/controller authority without a daemon peer; RPC checks retained daemon before hello, and MCP/terminal check every later protected daemon IPC. S5 composes logical control codec over S3 transport.

**Postconditions:**
- Preserve exact shared fields/versions and ownership; never invent a client-owned schema.
- Unknown, unavailable or possibly-written state cannot become absent, running success, replay permission or public qualification.

### 2.10 `WslByteChannel`

```typescript
interface WslByteChannel {
 readonly incoming: AsyncIterable<Uint8Array>;
 write(bytes: Uint8Array): Promise<void>;
 endInput(): Promise<void>;
}
```

**Returns:** `WslByteChannel` — Exact HLD r4 sc4 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

**Errors:**
- `upgrade-required` when Strict codec or required capability/version validation refuses before affected dispatch.
- `wrong-context` when Independent live selection/binding/UID/boot observation differs; no default-context fallback.
- `unqualified` when The requested admission role lacks authenticated matching runtime/artifact/grant or safe storage.

**Preconditions:**
- Apply the approved HLD r4 role/mode/state admission rule; installer or selection bootstrap is distinct from application execution and needs no live daemon.
- For enrolled work require current exact binding; a pre-enrollment bootstrap instead retains verified selection/UID/boot and cannot open stores.
- Prerequisite Story designs are not implemented capabilities; native baseline and relevant proving cases remain later build gates.
- Selection-control and enrolled control use fixed installer/controller authority without a daemon peer; RPC checks retained daemon before hello, and MCP/terminal check every later protected daemon IPC. S5 composes logical control codec over S3 transport.

**Postconditions:**
- Preserve exact shared fields/versions and ownership; never invent a client-owned schema.
- Unknown, unavailable or possibly-written state cannot become absent, running success, replay permission or public qualification.

### 2.11 `WslTransportSession`

```typescript
interface WslTransportSession {
 readonly hello: WslGatewayHelloV1;
 readonly lifetime: WslRetainedLifetime;
 readonly channel: WslByteChannel;
 close(reason: 'caller' | 'eof' | 'deadline'): Promise<WslOperationLifetime>;
 awaitClosed(): Promise<WslOperationLifetime>;
}
```

**Returns:** `WslTransportSession` — Exact HLD r4 sc4 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

**Errors:**
- `upgrade-required` when Strict codec or required capability/version validation refuses before affected dispatch.
- `wrong-context` when Independent live selection/binding/UID/boot observation differs; no default-context fallback.
- `unqualified` when The requested admission role lacks authenticated matching runtime/artifact/grant or safe storage.

**Preconditions:**
- Apply the approved HLD r4 role/mode/state admission rule; installer or selection bootstrap is distinct from application execution and needs no live daemon.
- For enrolled work require current exact binding; a pre-enrollment bootstrap instead retains verified selection/UID/boot and cannot open stores.
- Prerequisite Story designs are not implemented capabilities; native baseline and relevant proving cases remain later build gates.
- Selection-control and enrolled control use fixed installer/controller authority without a daemon peer; RPC checks retained daemon before hello, and MCP/terminal check every later protected daemon IPC. S5 composes logical control codec over S3 transport.

**Postconditions:**
- Preserve exact shared fields/versions and ownership; never invent a client-owned schema.
- Unknown, unavailable or possibly-written state cannot become absent, running success, replay permission or public qualification.

### 2.12 `openWslSession`

```typescript
declare function openWslSession(request: WslOpenRequestV1, signal: AbortSignal): Promise<WslTransportSession>;
```

**Parameters:**
- `request: WslOpenRequestV1` — Exact approved sc4 input; validated by its owning Story before effects.
- `signal: AbortSignal` — Exact approved sc4 input; validated by its owning Story before effects.

**Returns:** `Promise<WslTransportSession>` — Exact HLD r4 sc4 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

**Errors:**
- `upgrade-required` when Strict codec or required capability/version validation refuses before affected dispatch.
- `wrong-context` when Independent live selection/binding/UID/boot observation differs; no default-context fallback.
- `unqualified` when The requested admission role lacks authenticated matching runtime/artifact/grant or safe storage.

**Preconditions:**
- Apply the approved HLD r4 role/mode/state admission rule; installer or selection bootstrap is distinct from application execution and needs no live daemon.
- For enrolled work require current exact binding; a pre-enrollment bootstrap instead retains verified selection/UID/boot and cannot open stores.
- Prerequisite Story designs are not implemented capabilities; native baseline and relevant proving cases remain later build gates.
- Selection-control and enrolled control use fixed installer/controller authority without a daemon peer; RPC checks retained daemon before hello, and MCP/terminal check every later protected daemon IPC. S5 composes logical control codec over S3 transport.

**Postconditions:**
- Preserve exact shared fields/versions and ownership; never invent a client-owned schema.
- Unknown, unavailable or possibly-written state cannot become absent, running success, replay permission or public qualification.

## 3. Data model changes

### 3.1 `Mode/state admission and private open handshake` — new

Proposed src/shared/wsl-gateway-protocol.ts owns exact sc4 codecs/assets; proposed src/bin/insrc-wsl-gateway.ts composes the fixed S1 bootstrap and S2 retained scope, not arbitrary shell code. Host launches trusted system wsl.exe with explicit distribution/non-root user, scrubbed loader/Node/shell/WSLENV environment and qualified argv. Host first sends one 4-byte big-endian length plus canonical strict UTF-8 WslOpenRequestV1 (≤65536 bytes); bootstrap returns one WslAdmissionFrameV1 hello/failure with the same nonce/context/mode, exact observed UID/boot/executor fingerprint/authority and required capabilities. Nonce is 32 cryptographic bytes lowercase hex. Decode duplicate/unknown fields, unsafe integers/UTF-8, versions, context and capabilities before exposing channel. Verified selection+installer can open control for S5 read-only status with no installation/daemon. Enrolled fixed installer/controller can control absent/stopped/recovery installation without selected application/socket. RPC requires exact enrolled application grant/release and retained live daemon peer before hello/data. MCP/terminal admit the exact trusted packaged application under enrolled qualification/production role; every later protected daemon IPC independently verifies its actual peer. No qualification flag bypass or public traffic from installer role.

**Call sites:**
- `src/shared/ipc-client.ts`
- `src/shared/daemon-process-client.ts`
- `src/shared/source-actor-client.ts`

### 3.2 `Shared session/channel and existing IPC adapter seam` — new

Expose exact openWslSession(request, AbortSignal), WslTransportSession.hello/lifetime/channel, WslByteChannel.incoming/write/endInput and idempotent close/awaitClosed from sc4. No channel is returned before admission; pending abort joins the retained bootstrap/request scope. Writes and async reads obey one bounded queue and surface WslGatewayError (JVM equivalent owns the same validated failure). Any possible application byte delivery before failure yields requestWritten=true; not-written is not inferred from a missing full frame. Adapt existing rpc/openStream/persistent-lane Socket seam privately after successful admission, with the logical connect event only then; never use raw child spawn as ready or rewrite public RPC payloads. Preserve unary/stream/result/error/current cancellation/deadline semantics. S3 publishes frame transport and capability envelope; S5 later injects its own logical sc6 codec/handler at composition, so S3 does not import or own S5 schema/controller code. Node/JVM share generated schema assets and independent byte-exact golden vectors; no client-owned transport fork.

**Call sites:**
- `src/shared/ipc-client.ts`
- `src/daemon/server.ts`

### 3.3 `Mode framing, PTY and bounded flow control` — new

After admitted hello, RPC and MCP retain existing raw protocol bytes; strip private frames before public MCP stdout and keep bounded diagnostics on stderr. Terminal/control remain 4-byte-big-endian length-prefixed canonical JSON records ≤65536 encoded bytes, never passed as raw control text to terminal/public MCP. Terminal strict base64 data ≤32768 decoded bytes may flow both directions; only host sends resize (integer columns/rows1..65535 character cells), allowlisted SIGINT/SIGTERM and one eof; no later host data. Linux sends exactly one exit with precisely one nonnull exitCode0..255 or observed signalNumber1..64; missing exit is disconnected/unresolved, not exit0. Only decoded data reaches a real host console/ConPTY and qualified Linux PTY; restore modes on errors/cancel. Unsupported/redirected terminal is terminal-required/terminal-unavailable. No extra FD through wsl.exe is assumed. S5 control payloads carry correlated requestId and validated tagged request/result; one accepted installation mutation under exclusion, ≤64 pending reads. Session buffered application bytes are ≤16MiB with producer backpressure, parallel bounded stderr drain, existing RPC16MiB frame/inflight/64pending/256abandoned/depth/node limits. Proposed warm15s/cold120s admission is measured separately from existing per-method deadlines.

**Call sites:**
- `src/shared/ipc-client.ts`
- `src/daemon/server.ts`

### 3.4 `Actual daemon peer and connection authority` — new

Before protected daemon IPC in RPC mode or later MCP/terminal operations, compare the actual live Unix-socket peer UID/boot/incarnation against the retained expected daemon actor and hold/recheck the descriptor through dispatch. This is an application-IPC requirement, not a prerequisite for fixed status/install/recovery control. The daemon observes the real Linux gateway/worker, never Windows PID/SID labels; trusted connection epochs/disconnect signals remain server-minted. Owner-sensitive requests retain their exact S2 Linux scope. Reuse managedTempSocketPeer live duplicated-socket observation without enabling WSL destructive cleanup. Reject caller-supplied owner authority and do not reparent connection-bound claims/leases on reconnect.

**Call sites:**
- `src/daemon/managed-temp-peer.ts`
- `src/daemon/server.ts`
- `src/shared/source-actor-client.ts`

### 3.5 `Scope-aware close, reconnect and uncertain operations` — new

Bind each session to immutable selected/enrolled context, admitted role/mode and S2 bootstrap/request lifetime. On EOF/cancel/host loss, close its Linux connection and join only that request scope. Accepted S5 transactions continue or recover under their own retained supervisor; committed installation daemon scope is not killed by normal session close. Report confirmed request closure or ownership-unresolved plus original recovery/operation reference; no generic universal cancel RPC. Fresh reconnect reobserves context/boot/executor and owns fresh peer authority. S5 inspect-operation uses current binding plus target operation/input/origin generation, without replaying a mutation or inheriting an old peer/lease. Preserve existing per-method outcome inspection for ordinary daemon mutations; transport failure never fabricates their durable success.

**Call sites:**
- `src/shared/ipc-client.ts`
- `src/daemon/server.ts`
- `src/daemon/managed-temp-peer.ts`

### 3.6 `Closed shared failure registry and role-specific errors` — new

Use exactly HLD sc4 WslGatewayFailureCode/WslGatewayCause, including terminal-required, protocol-invalid, recovery-required, busy and installation-absent. Normative mappings: version/capability→upgrade-required; changed registration/user/boot or actual peer→wrong-context; unsafe storage/runtime/grant→unqualified; malformed/oversized frame→protocol-invalid; no terminal→terminal-required; absent application→installation-absent; active transaction→recovery-required; lease conflict→busy; EOF/deadline→disconnected unless native closure is unresolved. Pre-dispatch requestWritten=false; after any possible delivery it remains conservatively true with known operationId. Invalid initial request may emit only bounded failure and close without inventing a nonce. S5 durable refusal (e.g. lane-switch-unsupported) stays an sc6 outcome/diagnostic, not a new transport code. Both adapters reject undeclared codes and preserve context/unqualified/recovery versus absent.

**Call sites:**
- `src/shared/ipc-client.ts`
- `src/shared/daemon-process-client.ts`
- `src/shared/source-actor-client.ts`

## 4. Diagrams

- [Sequence diagram](docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S003/sequence-diagram.html)

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc4` | implements | Implement the exact approved HLD r4 sc4 within this Story; details below specify its producer behavior. No sibling contract or implementation is adopted. |
| `sc1` | consumes | Consume the exact approved HLD r4 sc1 without redefining its owner. Role/mode admission, context snapshots, scopes, wire/status/query and grant policy remain those of the owning Story; do not infer implementation from its draft. |
| `sc2` | consumes | Consume the exact approved HLD r4 sc2 without redefining its owner. Role/mode admission, context snapshots, scopes, wire/status/query and grant policy remain those of the owning Story; do not infer implementation from its draft. |
| `sc3` | consumes | Consume the exact approved HLD r4 sc3 without redefining its owner. Role/mode admission, context snapshots, scopes, wire/status/query and grant policy remain those of the owning Story; do not infer implementation from its draft. |

## 6. Error paths

**Error cases**

- **Native environment or required capability is unavailable** (recoverable)
  - Detection: S1 live observation/policy, required native probe or exact case inventory reports unavailable/failed/mismatched context.
  - Response: Refuse the affected operation, preserve state/evidence and report unavailable. Do not switch distro/user/runtime or count skipped native cases as passed.
  - User impact: The selected environment needs explicit repair/qualification; unrelated work and data stay intact.
- **Hello/frame/context or mode is invalid** (recoverable)
  - Detection: Strict length/schema/UTF-8/nonce/mode/capability parser or sc1/sc2/sc3 comparison fails before data admission.
  - Response: Return bounded failure and close the owned session; no bytes reach public MCP stdout or daemon dispatch.
  - User impact: Spoofed or wrong-environment endpoints cannot expose protected data.
- **Actual Unix peer differs from retained daemon authority** (recoverable)
  - Detection: Kernel socket peer UID/incarnation/boot and live target checks disagree or cannot be observed.
  - Response: Refuse before protected request writes; retain uncertain owner state and do not trust caller PID/SID labels.
  - User impact: No cross-user or substituted daemon connection.
- **Partial write, disconnect or timeout after possible delivery** (recoverable)
  - Detection: Track first possible application-byte write; incomplete response/stream, EOF or deadline follows it.
  - Response: Mark requestWritten conservatively and expose disconnected/uncertain state; query durable outcome for mutations, never replay automatically.
  - User impact: A completed mutation cannot silently run twice.
- **Backpressure, malformed fragmentation or abandoned-ID capacity exceeds bounds** (recoverable)
  - Detection: Per-mode frame/depth/node/pending/inflight/abandoned/queue counters exceed policy or output stops draining.
  - Response: Pause bounded readers, then cancel/close through S2 as required. Preserve per-method deadlines and no unbounded buffering.
  - User impact: Slow or malicious endpoints cannot leak memory or strand unowned work.
- **Cancel/terminal/connection teardown cannot prove Linux closure** (recoverable)
  - Detection: Native PTY/peer/supervisor/stream closure or S2 drain receipt remains unavailable.
  - Response: Report ownership-unresolved with the original operation reference; do not accept a new owner or equate Windows exit0 with completion.
  - User impact: Recovery remains visible and protected.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| MCP public stdout vs private control preface | Decode private hello before forwarding MCP bytes; diagnostics only on bounded stderr. |
| Terminal resize/control with only wsl.exe stdin/stdout | Use a logical mode-specific framed channel after hello on the ordinary private stdio transport: tagged terminal data/resize/signal/EOF records. No extra inherited Linux FD through wsl.exe is assumed. RPC/MCP modes remain raw after hello. Render only decoded terminal data into the host console/ConPTY; control framing never passes through a terminal emulator. |
| Direct WSL-native Unix client | Same S1 installed guard and live peer rules; it need not traverse Windows gateway merely for transport. |
| Owner-sensitive reconnect | Create fresh peer/session authority; preserve old claims/leases unresolved and never transfer them to the new gateway. |
| Fresh or stopped installation control | Admit trusted selection-status or enrolled installer/controller using its own executor fingerprint and S2 bootstrap/request scope, without daemon peer. S5 handler enforces read-only selection scope; application RPC remains denied until enrolled/granted and actual daemon peer verified. |
| Control session closes after persistent COMMIT | Drain only sc4 request lifetime. S2/S5 retained transaction/installation supervisor accounts for running daemon; reconnect reads status/outcome rather than replaying or killing it. |
| Node/JVM sees terminal-required or invalid frame | Decode exact declared code/cause or reject unknown schema; retain possible-write uncertainty and never translate unqualified/recovery into absent. |

**Invariants to preserve**

- The daemon owns stores; existing IPC methods/payloads and human workflow approval semantics remain authoritative. [[c1]]
- Only the Story's approved HLD contracts are implemented; sibling designs and native support remain separate gates. [[c2]]
- Kernel-observed socket peer and server-minted connection epoch/identity remain authority; wire metadata and connection labels remain informational. [[c3]]
- Apply approved HLD r4 role/mode/scoped ownership and shared schema boundaries. Installer control is not application authority; lifecycle completion is not published delivery. Native evidence remains unverified and no WSL destructive cleanup is enabled. [[c90]]

## 7. Test strategy

**Test framework:** `Existing node:test + node:assert/strict *.test.ts and the owned npm test coordinator under Node22.22.1+ within22.x. Native cases run in the actual Windows VM/WSL context, with backend/pressure/interruption fixtures on the WSL Linux filesystem; missing access/cases are unavailable, never pass.`

**Test levels**

- **contract** — Independent strict framing/nonce/context/mode/version/limit vectors validate Node/JVM/launcher behavior.
  - Subjects: `contract: WSL gateway schemas and mode vectors agree across adapters`
  - Fixtures: `Boundary vectors for fragmentation/duplicate keys/UTF-8/depth/count/oversize/replay and all4modes.`
- **integration** — Actual socket credentials/retained target, substituted socket/distro/user and forged wire owner data cannot grant access.
  - Subjects: `integration: WSL gateway refuses wrong live peer before protected writes`
  - Fixtures: `Existing Unix IPC/peer fixtures plus wrong-peer/user/target witnesses; assert zero protected bytes before admission.`
- **integration** — Exercise partial writes/terminal frames/EOF/queued reads/cancel/reconnect and S2 unresolved closure without replay.
  - Subjects: `integration: WSL gateway cancellation and uncertain writes preserve ownership`
  - Fixtures: `Bounded in-flight/backpressure fixtures, operation counters and retained owner tickets; current method deadlines preserved.`
- **live** — Use actual Windows host+WSL packaged gateway, hostile peer/context, Unicode arguments, ConPTY/Linux-PTY and clean MCP stdout.
  - Subjects: `live: Windows WSL gateway qualifies RPC MCP terminal and control modes`
  - Fixtures: `Exact S1 profile/sc2 runtime, native host console/interop, fake/real protected daemon peers, resize/Ctrl-C/EOF and slow reader tests; actual S2 closure.`
- **integration** — Compare current methods/results/errors/subscriptions/cancel/deadlines and connection-epoch ownership.
  - Subjects: `integration: WSL gateway preserves existing Linux and macOS IPC semantics`
  - Fixtures: `Current ipc-client/ipc-lane/server/source-actor peer regressions and shared golden protocol vectors.`
- **integration** — Prove the exact role/mode table and deny protected application bytes on bootstrap authority.
  - Subjects: `integration: WSL control admits fresh stopped recovery without daemon peer`
  - Fixtures: `Authenticated empty selection, empty binding, stopped/corrupt/active controller and no socket; wrong executor/peer fixtures; independent dispatch sentinels.`
- **contract** — Prove factory readiness and byte-exact shared registry/direction/encoding/limit semantics for Node/JVM.
  - Subjects: `contract: WSL open channel terminal and control vectors cross-decode`
  - Fixtures: `Independent request/hello/failure/terminal/control byte vectors, fragmented lengths/UTF-8/base64, extra fields, terminal-required, nonallowlisted injection, resize bounds and malformed exit.`, `Backpressure/stderr stalls, abort before hello, immediate child exit, missing terminal exit and request EOF versus persistent ownership.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `contract: WSL gateway schemas and mode vectors agree across adapters`, `integration: WSL gateway refuses wrong live peer before protected writes`, `live: Windows WSL gateway qualifies RPC MCP terminal and control modes`, `integration: WSL control admits fresh stopped recovery without daemon peer`, `contract: WSL open channel terminal and control vectors cross-decode` |
| `ac2` | `integration: WSL gateway cancellation and uncertain writes preserve ownership`, `live: Windows WSL gateway qualifies RPC MCP terminal and control modes`, `integration: WSL gateway preserves existing Linux and macOS IPC semantics`, `integration: WSL control admits fresh stopped recovery without daemon peer`, `contract: WSL open channel terminal and control vectors cross-decode` |
| `ac3` | `integration: WSL gateway refuses wrong live peer before protected writes`, `integration: WSL gateway cancellation and uncertain writes preserve ownership`, `live: Windows WSL gateway qualifies RPC MCP terminal and control modes` |
| `ac4` | `integration: WSL gateway preserves existing Linux and macOS IPC semantics`, `contract: WSL open channel terminal and control vectors cross-decode` |

## 8. Alternatives considered

### 8.1 a1: Bounded hello then mode-specific byte streams — **CHOSEN**

Use one private launch/session with a bounded context preface followed by the existing protocol bytes.

Keep the per-client HLD gateway. Parse and strip a versioned length-bounded control hello on private pipes before opening RPC/MCP/terminal/control mode data. Preserve existing RPC frame/stream bytes and deadlines; control/cancel/PTY metadata is distinguished by the mode-specific private adapter. Apply all exact approved HLD r4 contracts: independent non-daemon control, isolated actual candidate execution, typed historical status/inspection, persistent-owner commit, shared wire/errors and receipt-gated delivery as relevant to this Story. No implementation or native pass is implied.

### 8.2 a2: Multiplexed private envelope for every frame

Wrap all private session traffic in one typed envelope and strip it before existing clients and handlers.

Use the same HLD per-client gateway/context/retained actor and version1 hello, then envelope every control/data/cancel/resize frame on its private channel. Adapters reconstruct unchanged public RPC/MCP/terminal bytes; no envelope reaches daemon method handlers.

**Rejected because:** Envelope-every-frame conflicts with r4 raw RPC/MCP bytes after hello and requires an HLD wire amendment. Choose raw existing lanes plus declared terminal/control framing and a single admitted port; both client runtimes prove the same vectors.

## 9. References

- **[[c1]]** `convention` `AGENTS.md`
- **[[c2]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/HLD.md`
- **[[c3]]** `code` `src/shared/ipc-client.ts`
- **[[c4]]** `code` `src/daemon/server.ts`
- **[[c5]]** `code` `src/daemon/managed-temp-peer.ts`
- **[[c6]]** `code` `src/shared/source-actor-client.ts`
- **[[c7]]** `code` `src/shared/daemon-process-client.ts`
- **[[c8]]** `analyze-bundle` `Design-all-first s3 analyzer discovery` — "S2/S3 analyzer profiles IpcClient/PersistentIpcLane/IpcServer and managedTempSocketPeer, with proposed sc4 names absent. Current source has bounded IPC lanes (16MiB frame/inflight,64pending,256abandon"
- **[[c9]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S003/evidence/design-self-check-2026-12-06.json`
- **[[c10]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DEF.md`
- **[[c11]]** `doc` `docs/testing.md`
- **[[c12]]** `doc` `https://learn.microsoft.com/en-us/windows/wsl/basic-commands`
- **[[c13]]** `doc` `https://learn.microsoft.com/en-us/windows/console/creating-a-pseudoconsole-session`
- **[[c90]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/HLD.md`
- **[[c91]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-CORRECTIONS.md`
- **[[c92]]** `analyze-bundle` `s1`
- **[[c116]]** `code` `src/shared/source-routing.ts`
- **[[c117]]** `code` `vscode-plugin/src/daemon/controller.ts`
- **[[c118]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGatewayService.kt`
- **[[c119]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/lifecycle/DaemonLifecycleService.kt`
- **[[c120]]** `code` `src/workflow/gates.ts`
