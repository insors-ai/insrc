<!-- insrc:artifact LLD-b96c401021db48d8-s2 -->

# LLD: STORY-b96c401021db48d8-s2 — Control the exact WSL daemon and its owned work

## Summary

**Epic:** `deliver-native-windows-daemon`
**HLD base run:** `wf-1796558545119-j0ohty`
**HLD effective hash:** `5a34b3c69ee4...`

S2 binds Linux daemon and child-process ownership to the selected WSL installation and current boot. It reuses retained kernel handles and supervisors so cancellation or launcher loss either confirms all owned work has ended or leaves a durable unresolved fence. Windows process exit never proves Linux cleanup.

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
**Owns:** `sc3` (Linux actor and operation lifetime)
**Consumes:** `sc1` (WSL environment and installation binding), `sc2` (Runtime, release provenance and qualification identity)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: WSL availability and exact native-profile inventory, Windows per-user enrollment/probe details, Linux runtime/native-load/build qualification and private binding storage. It defines cross-cutting environment/evidence identities used by every later Story; it does not create daemon RPC or installation transaction ownership. Own separate selection/enrollment snapshots and idempotent private anchor reservation before payload install; exact immutable subject/policy and distinct installer/qualification/activation signature codecs/verifiers. Enrollment/runtime/probe internals remain private; no S3 dependency or full controller implementation. — owns `sc1`, `sc2`
- `s3`: Windows argv launch and WSL bootstrap/Unix gateway internals, control framing, peer verification and RPC/MCP/terminal transport modes. Public session semantics are shared; no client implementation or storage access belongs here. Own exact open/admit/channel/close port, mode-state admission table, shared failure/cause registry, terminal/control byte framing and generated Node/JVM vectors. S5 composes its logical command codec/handler onto S3 framing after that Story lands; S3 never imports the later S5 schema/implementation; no live daemon prerequisite on fixed control admission. — owns `sc4`
- `s4`: Canonical repository/locator verification and the full backend/provider/credential/watcher/tool workload suite on the WSL filesystem. Mapping implementations and per-tool compatibility adapters are private; consumers use the canonical location and capability reports. Qualify guarded actual backend/provider paths under isolated candidate authority, retain canonical paths and cleanup refusal; fixtures do not redefine admission or release authorization. — owns `sc5`
- `s5`: Authenticated source/managed installer routing, transactional activation/update/rollback/recovery, Windows-facing setup wrappers and exact durable outcome decoding. The Linux journal implementation remains private and host clients cannot become a second release authority. Own authoritative status/inspect-operation producer, operation-id ledger/tombstones, exact input digest and source/managed transaction integration including commit-before-success. New Linux managed activation and WSL promotion adapter are explicit delivery work; operation ledger internals and signing/release invocation remain private. — owns `sc6`
- `s6`: Terminal/MCP packaging and registration plus VS Code Windows/remote-host integration, context selection, file-link mapping and native user-flow evidence. It implements shared contracts and cannot own a shared transport contract needed by the independent JetBrains branch. Implement shared factory/codecs/status/query/error semantics in terminal/MCP/VS Code host adapters; explicit enrollment/setup consent, truthful delivery state and no mutation replay. No independent transport/status schema or daemon runtime on ambient Windows Node.
- `s7`: JVM process/stream adapter and packaged JetBrains discovery/control/settings/reconnect implementation. It consumes the same profile, location and transport contracts without introducing a client-owned store or release selector. Implement the same wire/status/query/error and lifetime contract in JVM/packaged assets, with off-EDT disposal and context-scoped single flight. No independent schema, release selector or unknown-absence fallback.
- `s8`: Exact artifact/environment qualification aggregation, negative/native failure matrix, compatibility signoff and the external cleanup-contract reconciliation handoff. S6/S7 private UI details are evidenced rather than adopted as shared architecture. Own separate delivery-id journal/finalizer/status/receipt, native full candidate proof, real approval snapshot and receipt-last publication. Workflow completion and delivery readiness are distinct; downstream release/cleanup owners consume published proof. No generic approval hook, BUILD payload rewrite, approval automation or production key. — owns `sc7`

## 2. Contract details

**Surface level:** internal-shared

### 2.1 `WslActorRefV1`

```typescript
interface WslActorRefV1 {
 readonly version: 1;
 readonly installationId: string;
 readonly profileId: string;
 readonly bindingGeneration: number;
 readonly bootId: string;
 readonly linuxPid: number;
 readonly incarnation: string;
 readonly role: 'daemon' | 'gateway' | 'supervisor' | 'worker';
}
```

**Returns:** `WslActorRefV1` — Exact HLD r4 sc3 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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

### 2.2 `WslBootstrapActorRefV1`

```typescript
interface WslBootstrapActorRefV1 {
 readonly version: 1;
 readonly profileId: string;
 readonly bindingGeneration: number;
 readonly selectionDigest: string;
 readonly linuxUid: number;
 readonly bootId: string;
 readonly linuxPid: number;
 readonly incarnation: string;
 readonly role: 'gateway' | 'supervisor' | 'worker';
}
```

**Returns:** `WslBootstrapActorRefV1` — Exact HLD r4 sc3 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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

### 2.3 `WslOperationLifetime`

```typescript
interface WslOperationLifetime {
 readonly operationId: string;
 readonly owner: WslActorRefV1 | WslBootstrapActorRefV1;
 readonly scope: 'bootstrap' | 'request' | 'transaction' | 'installation';
 readonly closeState: 'open' | 'closing' | 'closed' | 'unresolved';
 readonly recoveryReference?: string | undefined;
}
```

**Returns:** `WslOperationLifetime` — Exact HLD r4 sc3 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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

### 2.4 `WslOwnershipCommitV1`

```typescript
interface WslOwnershipCommitV1 {
 readonly version: 1;
 readonly operationId: string;
 readonly installationId: string;
 readonly daemon: WslActorRefV1;
 readonly supervisor: WslActorRefV1;
 readonly durableIntentDigest: string;
 readonly state: 'pending' | 'committed' | 'unresolved';
 readonly recoveryReference?: string | undefined;
}
```

**Returns:** `WslOwnershipCommitV1` — Exact HLD r4 sc3 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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

### 2.5 `WslRetainedLifetime`

```typescript
interface WslRetainedLifetime {
 readonly snapshot: WslOperationLifetime;
 cancel(reason: 'caller' | 'eof' | 'deadline'): Promise<WslOperationLifetime>;
 awaitClosed(): Promise<WslOperationLifetime>;
}
```

**Returns:** `WslRetainedLifetime` — Exact HLD r4 sc3 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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

### 2.6 `commitWslInstallationOwner`

```typescript
declare function commitWslInstallationOwner(operationId: string, intentDigest: string): Promise<WslOwnershipCommitV1>;
```

**Parameters:**
- `operationId: string` — Exact approved sc3 input; validated by its owning Story before effects.
- `intentDigest: string` — Exact approved sc3 input; validated by its owning Story before effects.

**Returns:** `Promise<WslOwnershipCommitV1>` — Exact HLD r4 sc3 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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

### 2.7 `captureStopTarget`

```typescript
function captureStopTarget(pid: number, options?: ProcessCapabilityOptions): Promise<StopTarget | undefined>;
```

**Parameters:**
- `pid: number` — Observed Linux daemon PID used only to capture a kernel-bound handle inside its verified WSL context.
- `options: ProcessCapabilityOptions` _(optional)_ — Existing authenticated native broker, readiness/request deadlines and abort signal.

**Returns:** `Promise<StopTarget | undefined>` — Existing retained daemon-only capability, or verified target absence. Access denied, wrong target or unverifiable capture is an error.

**Errors:**
- `ProcessCapabilityError` when Existing denied/unsupported/unverifiable/wrong-target/protocol/timeout/cancelled/spawn/closed categories remain distinguishable.

**Preconditions:**
- Use only the existing allowed daemon executable/entry policy. Do not broaden the daemon-only broker to arbitrary gateway/tool PIDs.
- Before capture, validate sc1/sc2 and boot/incarnation; retain the handle through the entire control operation.

**Postconditions:**
- No numeric PID reacquisition or process-name scan fallback.
- Daemon exit and all-descendant closure are independent required facts; closing the observing handle does not itself authorize a target signal.

## 3. Data model changes

### 3.1 `Context-scoped retained capabilities` — new

Proposed src/shared/wsl-actor-lifetime.ts implements exact sc3. WslBootstrapActorRefV1 binds profile/generation/selectionDigest/Linux UID/boot/incarnation to a retained gateway/supervisor/worker without inventing an installation id; it permits fixed bootstrap work and no store grant. WslActorRefV1 instead requires exact enrolled installation binding and role. Both are observations, never standalone signal rights. Retain real pidfds, native authenticated control sockets and supervisor tickets privately; distinguish daemon/gateway/transaction/persistent-supervisor handles. Reuse fixed-purpose Linux pidfd/subreaper support without widening daemon-only captureStopTarget executable rules. S1 primitive enrollment/probe support is already independent of S2; this Story supplies later gateway/operation scopes consuming S1 verification.

**Call sites:**
- `src/shared/daemon-process-client.ts`
- `src/shared/source-actor-client.ts`
- `src/native/source-actor/main.c`

### 3.2 `Request, transaction and installation lifetimes` — new

Each scope has one retained owner and its own exact owned descendants. Bootstrap/request cancellation is idempotent and joins only that scope. A newly accepted mutation is owned by a separately retained transaction supervisor, so host EOF does not abandon or implicitly rollback it. A deliberately running daemon belongs to a persistent installation supervisor after explicit COMMIT. closeState open→closing→closed requires exit/reaping/pipe/request/durable completion for the scope being closed; a live committed daemon is not falsely reported closed when its request scope ends. setsid/detached descendants remain supervised; wsl.exe exit or Windows-handle disposal is not Linux proof. Repeated closure cannot broaden target set. Unprovable scope/supervisor failure stays unresolved with durable recovery reference and fences replacement; no PID reacquisition/name scan/age-based retirement.

**Call sites:**
- `src/shared/source-actor-client.ts`
- `src/shared/managed-temp-launch.ts`
- `src/daemon/source-transaction-host.ts`

### 3.3 `Persistent ownership commit and recoverable handoff` — new

S5 chooses lifecycle/selection intent and calls commitWslInstallationOwner only after candidate capture/durable startup record and readiness. S2 validates exact operationId/intent digest, held target/supervisor and current binding/boot, executes native COMMIT and records WslOwnershipCommitV1 acknowledgement as pending/committed/unresolved idempotently. The persistent supervisor and child accountability survive request/transaction observer closure; no unowned detach is permitted. Source maps to existing SourceNativeActor.commit and NativeSourceTransactionHost.settled; preserve source journal V1 internal outcome-before-settle ordering, while S5 wrapper withholds successful sc6 outcome until COMMIT plus its own operation ledger settle. New managed lane must call the same S2 port. Host loss around acknowledgement preserves recoverable pending intent; it cannot be guessed committed/dead. Reopening recovery uses exact native ticket/boot/incarnation proof, not serialized labels. Connection-bound owner leases are never moved to a replacement peer. NativeSourceTransactionHost.settled has a void result and may merely observe childrenClosed when its actor exited; that return and a source committed outcome are never WslOwnershipCommitV1 proof. A closed-subtree receipt cannot be converted into a live-owner COMMIT acknowledgement. Only the exact authenticated retained supervisor, matching operation/intent, UID/boot/incarnation and native COMMITTED receipt can yield committed; a lost acknowledgement stays pending/unresolved until the same receipt is recovered idempotently, without spawning again.

**Call sites:**
- `src/shared/source-actor-client.ts`
- `src/shared/managed-temp-launch.ts`
- `src/daemon/source-transaction-host.ts`

### 3.4 `Store-owner admission and interrupted recovery` — invariant-change

Keep the existing Linux run-file/startup/mutation exclusion. A replacement cannot acquire store access while a prior owner or its owned work is unclosed/unresolved. On WSL reboot old boot-specific handles are invalidated, not reopened by PID; prove prior identity absence plus native supervisor scope completion using qualified evidence, or require guarded operator recovery. A private new process may resume only the exact recorded operation/release/context under the existing controller; no profile rebinding, global WSL shutdown/terminate, user-wide kill or cleanup-record retirement belongs to this Story. Shared helper changes retain Linux and Darwin tests; S5 alone decides lifecycle/update intent and release selection.

**Call sites:**
- `src/daemon/source-transaction-host.ts`
- `src/cli/services/lifecycle.ts`
- `src/shared/daemon-process.ts`
- `src/bin/insrc-shutdown-watchdog.ts`

### 3.5 `Terminal source decision versus persistent owner proof` — new

S2 produces two distinct facts for S5: (1) exact request/transaction/subtree closure, and (2) the live persistent-owner COMMIT acknowledgement bound to the same operationId and durable ownershipIntentDigest. There is no implication from (1) to (2). If creator death after source committed publication closes a not-yet-COMMITTED candidate, report unresolved ownership commit plus proved candidate closure; never synthesize committed from source recovery/settled. S5 preserves the selected authenticated release and intended-running state, classifies original A and recovery B as recovery-required, and requires a new explicit start C after all prior/candidate scopes and source consistency have been proved. S2 then permits retirement of the physical owner fence only on that exact closure proof; it preserves durable intent/pins/recovery evidence and does not decide to restart. If any scope or controller remains live/unknown, retain the fence. For native COMMIT succeeded but acknowledgement lost, authenticate the resident supervisor/ticket and same intent, recover the same acknowledgement and do not launch a replacement. A terminal record is immutable; later resolution associations do not rewrite it. Source and managed lane consumers must obey the same distinction. No source journal V1 format, public IPC or sc3 signature change is required.

**Call sites:**
- `src/daemon/source-update-transaction.ts`
- `src/daemon/source-transaction-host.ts`
- `src/shared/source-actor-client.ts`
- `src/native/source-actor/main.c`

## 4. Diagrams

- [Sequence diagram](docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S002/sequence-diagram.html)

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc3` | implements | Implement the exact approved HLD r4 sc3 within this Story; details below specify its producer behavior. No sibling contract or implementation is adopted. |
| `sc1` | consumes | Consume the exact approved HLD r4 sc1 without redefining its owner. Role/mode admission, context snapshots, scopes, wire/status/query and grant policy remain those of the owning Story; do not infer implementation from its draft. |
| `sc2` | consumes | Consume the exact approved HLD r4 sc2 without redefining its owner. Role/mode admission, context snapshots, scopes, wire/status/query and grant policy remain those of the owning Story; do not infer implementation from its draft. |

## 6. Error paths

**Error cases**

- **Native environment or required capability is unavailable** (recoverable)
  - Detection: S1 live observation/policy, required native probe or exact case inventory reports unavailable/failed/mismatched context.
  - Response: Refuse the affected operation, preserve state/evidence and report unavailable. Do not switch distro/user/runtime or count skipped native cases as passed.
  - User impact: The selected environment needs explicit repair/qualification; unrelated work and data stay intact.
- **Retained Linux target changed or handle capture is denied** (recoverable)
  - Detection: Broker/kernel identity/boot/UID/entry comparison fails, or pidfd/native capability returns denied/unsupported/unverifiable.
  - Response: Return the exact category, release only owned observer resources and retain any unresolved owner fence; no numeric PID signal fallback.
  - User impact: Wrong/stale daemon metadata cannot terminate unrelated work.
- **Host gateway disappears with Linux descendants still active** (recoverable)
  - Detection: EOF/close is observed while S2 supervisor child inventory/reaping or retained handles still show live/unconfirmed work.
  - Response: Enter closing and request bounded owned drain; report closed only after actual child proof, otherwise unresolved with recovery reference.
  - User impact: Transport exit cannot claim cleanup or admit a replacement store owner.
- **Supervisor dies before publishing complete closure** (recoverable)
  - Detection: Resident control socket/retained supervisor handle closes or times out without matching boot/operation/child receipt.
  - Response: Keep private intent/tickets/fence; recovery must independently prove exact original absence and scope closure or stay unresolved.
  - User impact: No stale journal deletion or guessed orphan reclamation.
- **Concurrent or restarted owner requests startup** (recoverable)
  - Detection: Run-file/mutation guard, live owner or active unresolved operation conflicts with proposed actor/startup grant.
  - Response: Refuse before store open; reconcile the exact existing operation and selected authority rather than spawning another daemon.
  - User impact: At most one verified store owner.
- **COMMIT acknowledgement or durable handoff record is uncertain** (recoverable)
  - Detection: Pending intent, native ticket/receipt, current exact boot/incarnation and durable operation digest disagree or cannot be read.
  - Response: Return unresolved/recovery with fence and original reference. Do not publish commit success, kill a remembered PID, detach unknown work or grant a second store owner.
  - User impact: Restart/retry joins guarded ownership rather than stopping a committed daemon accidentally.
- **Source terminal decision exists but live persistent COMMIT is unproved** (recoverable)
  - Detection: Exact source outcome precedes settled; native receipt is absent, lost or only proves exited-child closure.
  - Response: Return pending/unresolved commit for S5 reconciliation. Preserve the exact receipt/intent/closure facts; only matching live COMMITTED proof yields committed. Proved closure permits S5 explicit fresh-start policy, never implicit replay.
  - User impact: A committed source selector alone cannot falsely report a running daemon.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Repeated cancellation of the same retained operation | Idempotently join the same closing/closed state; do not capture another PID. |
| WSL reboot or PID reuse | Invalidate prior boot handles; reacquire only qualified exact recorded authority, never a matching numeric PID. |
| Gateway role differs from daemon role | Use fixed-purpose S2 gateway supervision; never relax daemon-only captureStopTarget executable rules. |
| Daemon exits before its descendants | Keep closing until descendants and request/pipe drains are proven complete. |
| Pre-enrollment control has no installation id | Use bootstrap owner selectionDigest/UID/boot/incarnation and no store access; never invent a daemon actor to satisfy admission. |
| Successful start or running update followed by host EOF | Only request/transaction scope settles; committed installation supervisor retains running daemon and descendants. Explicit stop later requires exact actor/descendant closure. |
| Creator dies after source committed decision and before native COMMIT | Candidate subtree is proved closed, COMMIT unresolved, physical owner fence retires only after all scopes/source consistency are proved; S5 reports intent running / observed stopped and requires explicit new start. No duplicate actor or false committed receipt. |

**Invariants to preserve**

- The daemon owns stores; existing IPC methods/payloads and human workflow approval semantics remain authoritative. [[c1]]
- Only the Story's approved HLD contracts are implemented; sibling designs and native support remain separate gates. [[c2]]
- Existing retained process handles, source tickets and independent descendant-closure proof remain required outside WSL as well. [[c3]]
- Apply approved HLD r4 role/mode/scoped ownership and shared schema boundaries. Installer control is not application authority; lifecycle completion is not published delivery. Native evidence remains unverified and no WSL destructive cleanup is enabled. [[c90]]

## 7. Test strategy

**Test framework:** `Existing node:test + node:assert/strict *.test.ts and the owned npm test coordinator under Node22.22.1+ within22.x. Native cases run in the actual Windows VM/WSL context, with backend/pressure/interruption fixtures on the WSL Linux filesystem; missing access/cases are unavailable, never pass.`

**Test levels**

- **unit** — Context/boot/generation/role mismatch and serialized PID/reference replay fail before signaling.
  - Subjects: `unit: WSL actor references cannot replace retained capabilities`
  - Fixtures: `Strict sc1/sc2/sc3 vectors and a signal sentinel; no real unrelated process signals.`
- **integration** — Retain original target across PID-file/socket replacement; concurrent start and startup grant cannot open stores twice.
  - Subjects: `integration: WSL lifecycle preserves exact target and single store owner`
  - Fixtures: `Existing daemon-process-client/source-actor/run-file fixtures and disposable actor/store-open sentinels.`
- **integration** — Exercise EOF/cancel/host loss and native supervisor death with detached/setsid descendants and incomplete closure.
  - Subjects: `integration: WSL cancellation preserves unresolved descendant fences`
  - Fixtures: `Owned subreaper fixture, durable before-fork tickets and independently confirmed child exits; no kill scans.`
- **live** — Actual WSL kernel verifies target retention, denied/missing capability, boot loss/recovery, descendants and unrelated work preservation.
  - Subjects: `live: WSL native process authority and interruption matrix`
  - Fixtures: `Recorded native baseline, isolated fixture users/context and unrelated process/distribution witnesses; explicit failure injections, logs and actual actor closure.`
- **integration** — Run existing retained-handle, source actor, supervisor/shutdown and run-file regressions on affected platforms.
  - Subjects: `integration: WSL lifecycle adapters preserve native Linux and Darwin guarantees`
  - Fixtures: `Exact changed-helper/runtime fingerprints; real Darwin evidence for affected native semantics, not Linux substitute.`
- **integration** — Prove normal session closure preserves persistent owner and rejects unknown handoff states.
  - Subjects: `integration: WSL persistent daemon survives request EOF after exact commit`
  - Fixtures: `Native retained root/transaction/installation scopes and independent unrelated-process witness.`, `Kill/cancel at capture, pending intent, startup/readiness, COMMIT request/ack/read-back, transaction close and request EOF; source and managed callers.`
- **contract** — Verify selection versus enrolled actor codec and scope-specific admission.
  - Subjects: `contract: WSL bootstrap scopes need no fictitious installation authority`
  - Fixtures: `Independent valid bootstrap scope with no installation id and negative daemon/store-grant attempts; forged/reused PID, wrong UID/boot/selection/digest vectors.`
- **integration** — Separate terminal source outcome, void settled/childrenClosed, actual native COMMITTED and lost-ack recovery.
  - Subjects: `integration: WSL source terminal closure cannot forge persistent COMMIT`
  - Fixtures: `Inject creator death in outcome-before-settle window: prove candidate closure, unresolved COMMIT and no automatic start.`, `Inject native COMMIT success then lost side acknowledgement: exact retained supervisor rejoin returns same acknowledgement; wrong boot/intent/ticket remains fenced.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `unit: WSL actor references cannot replace retained capabilities`, `integration: WSL lifecycle preserves exact target and single store owner`, `live: WSL native process authority and interruption matrix`, `integration: WSL persistent daemon survives request EOF after exact commit`, `contract: WSL bootstrap scopes need no fictitious installation authority`, `integration: WSL source terminal closure cannot forge persistent COMMIT` |
| `ac2` | `integration: WSL cancellation preserves unresolved descendant fences`, `live: WSL native process authority and interruption matrix`, `integration: WSL persistent daemon survives request EOF after exact commit`, `integration: WSL source terminal closure cannot forge persistent COMMIT` |
| `ac3` | `integration: WSL lifecycle preserves exact target and single store owner`, `integration: WSL cancellation preserves unresolved descendant fences`, `live: WSL native process authority and interruption matrix`, `integration: WSL persistent daemon survives request EOF after exact commit`, `contract: WSL bootstrap scopes need no fictitious installation authority`, `integration: WSL source terminal closure cannot forge persistent COMMIT` |
| `ac4` | `integration: WSL lifecycle adapters preserve native Linux and Darwin guarantees` |

## 8. Alternatives considered

### 8.1 a1: Context-bound existing Linux capabilities — **CHOSEN**

Wrap existing retained Linux actors in sc1/sc2 context and expose sc3 references as observations, never signal authority.

Reuse retained daemon handles, native subreaper ownership and run-file guards. Add a WSL context/lifetime join and fixed-purpose gateway actor support under the existing Linux native ownership boundary. Keep serializable WslActorRefV1 separate from private retained descriptors and verified descendant-closure receipts. Apply all exact approved HLD r4 contracts: independent non-daemon control, isolated actual candidate execution, typed historical status/inspection, persistent-owner commit, shared wire/errors and receipt-gated delivery as relevant to this Story. No implementation or native pass is implied.

### 8.2 a2: Dedicated WSL native lifetime façade

Add a separate fixed-purpose WSL lifetime manager that delegates to the current Linux process primitives.

Keep sc3 and sc1/sc2 unchanged, but introduce an independent WSL façade process responsible for actor inventory, retention and drain. It invokes the existing native primitives rather than creating a Windows service or changing IPC ownership.

**Rejected because:** Both options can preserve sc3, but an extra lifetime facade adds a retained supervisor/handoff/failure surface. Choose context/scoped wrappers over existing proven native capability owners and explicitly add COMMIT rather than maintaining another actor inventory authority.

## 9. References

- **[[c1]]** `convention` `AGENTS.md`
- **[[c2]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/HLD.md`
- **[[c3]]** `code` `src/shared/daemon-process-client.ts`
- **[[c4]]** `code` `src/shared/source-actor-client.ts`
- **[[c5]]** `code` `src/shared/managed-temp-launch.ts`
- **[[c6]]** `code` `src/native/source-actor/main.c`
- **[[c7]]** `code` `src/shared/daemon-process.ts`
- **[[c8]]** `code` `src/daemon/source-transaction-host.ts`
- **[[c9]]** `code` `src/cli/services/lifecycle.ts`
- **[[c10]]** `code` `src/bin/insrc-shutdown-watchdog.ts`
- **[[c11]]** `analyze-bundle` `Design-all-first s2 analyzer discovery` — "Eight-probe S2/S3 analyzer maps captureStopTarget/StableProcessHandle/StopTarget, SourceNativeActor tickets and supervised managed-temp launch;12 inferred retained-target callers include source actors"
- **[[c12]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S002/evidence/design-self-check-2026-12-06.json`
- **[[c13]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DEF.md`
- **[[c14]]** `doc` `docs/testing.md`
- **[[c90]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/HLD.md`
- **[[c91]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-CORRECTIONS.md`
- **[[c92]]** `analyze-bundle` `s1`
- **[[c117]]** `code` `src/shared/source-routing.ts`
- **[[c118]]** `code` `src/shared/ipc-client.ts`
- **[[c119]]** `code` `vscode-plugin/src/daemon/controller.ts`
- **[[c120]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGatewayService.kt`
- **[[c121]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/lifecycle/DaemonLifecycleService.kt`
- **[[c122]]** `code` `src/workflow/gates.ts`
- **[[c123]]** `code` `src/daemon/source-update-transaction.ts`
- **[[c124]]** `code` `src/shared/source-installation.ts`
- **[[c125]]** `code` `src/bin/insrc-source-control.ts`
- **[[c126]]** `code` `src/workflow/artifact-core/store.ts`
- **[[c127]]** `code` `src/workflow/artifact-core/lifecycle-service.ts`
- **[[c128]]** `code` `src/workflow/artifact-core/write-authority.ts`
- **[[c129]]** `code` `src/daemon/threads/artifact-write-authority.ts`
- **[[c130]]** `code` `src/daemon/lifecycle-registry.ts`
- **[[c131]]** `code` `scripts/linux-daemon-signing-ledger.mjs`
