<!-- insrc:artifact LLD-b96c401021db48d8-s7 -->

# LLD: STORY-b96c401021db48d8-s7 — Use the WSL daemon from JetBrains

## Summary

**Epic:** `deliver-native-windows-daemon`
**HLD base run:** `wf-1796558545119-j0ohty`
**HLD effective hash:** `5a34b3c69ee4...`

S7 lets the packaged JetBrains plugin use the selected WSL daemon through the same shared contracts as other clients. It adds JVM transport and control adapters while preserving current daemon results, consent, workflow interactions and off-UI-thread operation. Windows native runtime refusal remains for direct execution; WSL routing is selected before that path.

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Data model changes](#3-data-model-changes)
4. [Diagrams](#4-diagrams)
5. [Interaction with shared contracts](#5-interaction-with-shared-contracts)
6. [Error paths](#6-error-paths)
7. [Test strategy](#7-test-strategy)
8. [Alternatives considered](#8-alternatives-considered)
9. [UX](#9-ux)
10. [References](#10-references)

## 1. HLD context

> See **HLD-b96c401021db48d8** § 2. Framework summary

**Rollout phase:** D — both current IDE branches
**Consumes:** `sc1` (WSL environment and installation binding), `sc2` (Runtime, release provenance and qualification identity), `sc3` (Linux actor and operation lifetime), `sc4` (Host gateway and local IPC session), `sc5` (Repository identity and client path translation), `sc6` (Installation control and durable outcome)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: WSL availability and exact native-profile inventory, Windows per-user enrollment/probe details, Linux runtime/native-load/build qualification and private binding storage. It defines cross-cutting environment/evidence identities used by every later Story; it does not create daemon RPC or installation transaction ownership. Own separate selection/enrollment snapshots and idempotent private anchor reservation before payload install; exact immutable subject/policy and distinct installer/qualification/activation signature codecs/verifiers. Enrollment/runtime/probe internals remain private; no S3 dependency or full controller implementation. — owns `sc1`, `sc2`
- `s2`: Kernel capability and boot/incarnation verification, Linux supervisor/subreaper behavior, gateway-versus-daemon handle distinctions and drain evidence. Its process implementation stays private; downstream code sees retained lifetime references and explicit unresolved outcomes. Own request/transaction/installation scope capabilities, persistent ownership COMMIT/receipt and interrupted handoff reconciliation. Signal/supervisor implementation remains private; S5 chooses intent/selection and transaction ordering. — owns `sc3`
- `s3`: Windows argv launch and WSL bootstrap/Unix gateway internals, control framing, peer verification and RPC/MCP/terminal transport modes. Public session semantics are shared; no client implementation or storage access belongs here. Own exact open/admit/channel/close port, mode-state admission table, shared failure/cause registry, terminal/control byte framing and generated Node/JVM vectors. S5 composes its logical command codec/handler onto S3 framing after that Story lands; S3 never imports the later S5 schema/implementation; no live daemon prerequisite on fixed control admission. — owns `sc4`
- `s4`: Canonical repository/locator verification and the full backend/provider/credential/watcher/tool workload suite on the WSL filesystem. Mapping implementations and per-tool compatibility adapters are private; consumers use the canonical location and capability reports. Qualify guarded actual backend/provider paths under isolated candidate authority, retain canonical paths and cleanup refusal; fixtures do not redefine admission or release authorization. — owns `sc5`
- `s5`: Authenticated source/managed installer routing, transactional activation/update/rollback/recovery, Windows-facing setup wrappers and exact durable outcome decoding. The Linux journal implementation remains private and host clients cannot become a second release authority. Own authoritative status/inspect-operation producer, operation-id ledger/tombstones, exact input digest and source/managed transaction integration including commit-before-success. New Linux managed activation and WSL promotion adapter are explicit delivery work; operation ledger internals and signing/release invocation remain private. — owns `sc6`
- `s6`: Terminal/MCP packaging and registration plus VS Code Windows/remote-host integration, context selection, file-link mapping and native user-flow evidence. It implements shared contracts and cannot own a shared transport contract needed by the independent JetBrains branch. Implement shared factory/codecs/status/query/error semantics in terminal/MCP/VS Code host adapters; explicit enrollment/setup consent, truthful delivery state and no mutation replay. No independent transport/status schema or daemon runtime on ambient Windows Node.
- `s8`: Exact artifact/environment qualification aggregation, negative/native failure matrix, compatibility signoff and the external cleanup-contract reconciliation handoff. S6/S7 private UI details are evidenced rather than adopted as shared architecture. Own separate delivery-id journal/finalizer/status/receipt, native full candidate proof, real approval snapshot and receipt-last publication. Workflow completion and delivery readiness are distinct; downstream release/cleanup owners consume published proof. No generic approval hook, BUILD payload rewrite, approval automation or production key. — owns `sc7`

## 2. Contract details

**Surface level:** internal

### 2.1 `DaemonRpc`

```typescript
interface DaemonRpc {
 fun call(method: String, params: Map<String, Any?>): DaemonResult;
 fun call(method: String, params: Map<String, Any?>, resultErrorIsFailure: Boolean): DaemonResult;
}
```

**Parameters:**
- `method: String` — Existing daemon method identifier, unchanged.
- `params: Map<String, Any?>` — Existing opaque JSON values; Any? is necessary for current JSON contract, never process/peer authority. Only S4-declared path fields are translated.
- `resultErrorIsFailure: Boolean` _(optional)_ — Existing result.error interpretation policy, preserving special method behavior.

**Returns:** `DaemonResult` — Existing object-vs-array/null/error and written/uncertain outcome semantics through a WSL adapter; unavailable never becomes a fabricated empty success.

**Preconditions:**
- Select the explicit sc1 profile and execution host before native Node/Unix socket construction.
- The injected WSL adapter uses sc4 modes/golden vectors, not a second Java-specific gateway protocol.
- Keep this existing API shape. WSL execution-host selection occurs before native runtime/source routing; use exact S3 openWslSession/WslByteChannel adapter and S5 tagged status/inspection, never fake native-Windows runtime/root or private wire variants.

**Postconditions:**
- Existing DaemonGateway result models and approval states remain intact.
- Native UnixSocketDaemonRpc behavior stays unchanged outside WSL Windows routing.
- Only positive current sc6 observed/absent status plus intended-context consent may enroll/install. Possibly-written control uses retained original operation id/input/origin generation; not-recorded/unavailable is not replay permission. Normal disposal closes request scope, not committed installation daemon.

### 2.2 `DaemonLifecycleService`

```typescript
class DaemonLifecycleService : PluginLifecycle {
 override fun onProjectOpened(ctx: ProjectContext): Unit;
 override fun onPluginUninstalled(): Unit;
}
```

**Parameters:**
- `ctx: ProjectContext` — Existing project lifecycle context, resolved to one immutable WSL location/profile for new operations.

**Returns:** `Unit` — Existing background/single-flight setup orchestration with truthful notification and consent, selected-context guard before probing/setup.

**Preconditions:**
- Run file/process/transport/native checks off the EDT; wait/close work cannot block the UI.
- A verified absent install state is required for setup. An unreachable/mismatched/unqualified WSL environment cannot be downgraded to DaemonState.ABSENT to trigger silent provisioning.
- Keep this existing API shape. WSL execution-host selection occurs before native runtime/source routing; use exact S3 openWslSession/WslByteChannel adapter and S5 tagged status/inspection, never fake native-Windows runtime/root or private wire variants.

**Postconditions:**
- Select WSL control before native PrivateNodeProvisioner; no fake Windows NodeRuntime or Linux binary path used as a Windows executable.
- No plugin-uninstall data purge or implicit daemon removal.
- Only positive current sc6 observed/absent status plus intended-context consent may enroll/install. Possibly-written control uses retained original operation id/input/origin generation; not-recorded/unavailable is not replay permission. Normal disposal closes request scope, not committed installation daemon.

## 3. Data model changes

### 3.1 `JVM WSL RPC and stream adapters` — new

Proposed jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/WslDaemonRpc.kt and jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/lifecycle/WslDaemonControl.kt consume shared sc1–sc6 schemas/assets with cross-language canonical vectors. Production gateway service must inject the selected adapter instead of unconditionally constructing UnixSocketDaemonRpc. Preserve existing DaemonRpc.call overload/null/error/array behavior and DaemonUnavailableException requestWritten. Inventory all PersistentDaemonLane/stream/connection/test/notification entry paths and adapt transport byte channels privately; no duplicated daemon handlers or payload schema. Use ProcessBuilder separate argv and qualified Windows encoding through sc4 adapter, private bounded stdout/stderr workers, owned process handles and cancellation. A host JVM PID is not a Linux owner. Failed hello or oversized/spoofed/private-frame input cannot reach feature code. S3 factory returns no writable application channel before hello validates current context/mode/authority/executor; host child-start/readiness is insufficient. Adapt existing Socket/JVM stream seam privately with generated shared Node/JVM assets and bounded writes/readers/close joins.

**Call sites:**
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGateway.kt`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGatewayService.kt`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/UnixSocketDaemonRpc.kt`

### 3.2 `Lifecycle selection and setup consent` — invariant-change

Choose Windows-to-WSL mode before DefaultPrivateNodeProvisioner/DefaultNodeRuntimeResolver/native script locator; keep their direct Windows runtime refusal and qualified Linux/macOS paths unchanged. No fake NodeRuntime object or ambient Windows Node/bash is returned. Current DaemonLifecycleService retains off-EDT and app single-flight discipline, but keys active work by immutable installation/generation so multiple projects cannot cross-route. A separate internal WSL availability model distinguishes unbound/verifying/ready/stopped/unavailable/wrong-context/unqualified/recovery from a verified absent installation. Only positive absence plus intended-context consent may start setup; remembered consent does not adopt a substituted environment. Invoke S5 controls and inspect durable outcomes rather than copy installer/journal logic. Existing UI errors and pending/withheld approvals remain truthful. Consume HLD r4 tagged WslStatusResultV1 rather than infer absence from isInstalled=false, missing active fingerprint, stopped intent, Process.exit or timeout. Unbound selection can read fixed-bootstrap status without daemon; explicit intended-context consent calls S1 enrollment before any S5 mutation. Empty enrolled anchor is not a running application. Installed running/stopped observations are distinct from intent and unavailable/recovery. Use exact requestId correlation versus retained operation UUID/inputDigest/origin generation for inspect-operation after possible writes, including after a newer command or restart. No replay from not-recorded, tombstone, unavailable or mismatch. Installer/control authority cannot execute application code; actual packaged fixture journeys use S1 signed qualification grant and production requires distinct activation. Decoder errors use exact S3 code/cause registry including terminal-required; do not invent codes or downgrade recovery to absent. Pipeline/Story completion is not delivery readiness; clients consume S1/sc6 availability and do not import S8 ledger/receipt implementation.

**Call sites:**
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/lifecycle/DaemonLifecycleService.kt`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/lifecycle/ScriptDaemonProvisioner.kt`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/lifecycle/DaemonLifecycleCommandRunner.kt`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/lifecycle/DefaultPrivateNodeProvisioner.kt`

### 3.3 `Project location, settings and packaging` — new

Provide a native accessible environment selector/settings row that displays distribution/user/status and offers Verify, Retry, Details and explicit change; use existing notification patterns for first setup. Persist only profile/location references, never credentials or an independent Linux release selector. Windows-host IDE opening a bound WSL UNC project uses gateway; qualified WSL remote backend uses Linux direct IPC after the same S1 guard. Determine actual JVM/backend host, not frontend window OS alone. S4 canonicalizes project/file locators and reverse-maps declared presentation paths; mixed contexts are partitioned or refused, never silently attached to a global default. Package/check all host launcher/shared schema/golden-vector assets through Gradle resource tasks and verify the ZIP with an isolated actual Windows IDE profile. Plugin binary/JBR/IDE versions are qualification inputs; a unit fake transport or source tree asset is not native packaged evidence.

**Call sites:**
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGatewayService.kt`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/lifecycle/DaemonLifecycleService.kt`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/lifecycle/ScriptDaemonProvisioner.kt`

### 3.4 `Reconnect, cancellation and plugin disposal` — invariant-change

Each request/stream references one admitted profile generation/session and preserves existing per-method deadlines and bounded lane capacities. Cancellation/uninstall/project close/reload stops admission, closes only owned host resources and waits off-EDT for S2/S3 confirmed Linux closure or exposes recovery-required. EOF/Process.waitFor/exit0 alone is not Linux descendant proof. Reconnect uses a fresh hello/peer/boot, rejects stale callbacks, retains last data as stale and reopens subscriptions only with current verified snapshot rules. Possibly-written mutations and approvals are not replayed; query S5/daemon outcome before prompting the user. Every blocked read/write/background task and child stream must be joined or retained unresolved at disposal; no kill-by-PID fallback, global WSL termination or cross-project cancellation. Scope-aware close/awaitClosed is for this bootstrap/request connection. An already accepted mutation retains its transaction supervisor and a committed persistent installation daemon survives host/plugin disposal. Record outcome/reference before replacing a session; no UI reload/profile switch kills a remembered PID or reassigns leases. Do not implement a global workflow completion hold or consume sc7 from this earlier Story.

**Call sites:**
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/UnixSocketDaemonRpc.kt`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGatewayService.kt`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/lifecycle/DaemonLifecycleService.kt`

## 4. Diagrams

- [Component dependencies](docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S007/component-dependency.html)

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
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
- **Windows WSL selection reaches native runtime/Unix-only path** (recoverable)
  - Detection: Execution-host/context guard observes a WSL mode before DefaultPrivateNodeProvisioner or unconditional UnixSocketDaemonRpc construction.
  - Response: Use admitted JVM WSL adapters or return unavailable; retain direct Windows native refusal and no fake NodeRuntime.
  - User impact: No Linux executable is launched as a Windows binary.
- **Unavailability is mapped to ABSENT and would trigger silent setup** (recoverable)
  - Detection: Internal context/status model sees unknown/wrong/unqualified state rather than positively verified absence.
  - Response: Bypass auto-provision policy, retain selected profile and notify Retry/Details/Choose environment.
  - User impact: Consent cannot silently install into another environment.
- **Native child pipes/readers saturate, framing fails or transport drops** (recoverable)
  - Detection: Bounded workers/queues/schema vectors detect overflow/invalid bytes, unexpected EOF, timeout or requestWritten.
  - Response: Cancel through sc4/S2, preserve uncertain mutation semantics and keep UI tasks off EDT.
  - User impact: No deadlock, unbounded buffering or fabricated empty result.
- **Project/plugin disposal or reconnect leaves old workers active** (recoverable)
  - Detection: Future/stream/process-handle joins and Linux drain receipts fail or a stale callback generation is observed.
  - Response: Fence old session, reject callbacks, retain unresolved reference; no PID scan/global WSL kill/automatic replay.
  - User impact: UI remains responsive and other projects/work remain protected.
- **Packaged schema/wrapper or project locator mismatches** (recoverable)
  - Detection: ZIP/resource hash/version, cross-language golden vector or sc5 authority/path validation fails.
  - Response: Refuse that adapter/profile before feature RPC and preserve native platform paths.
  - User impact: Packaged builds cannot drift from backend contracts.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| DaemonResult contains an array, meaningful null or payload result.error | Preserve existing DaemonRpc overload and parser rules; do not coerce to empty object/failure indiscriminately. |
| Windows frontend with Linux remote backend | Choose actual JVM/backend host; use guarded direct Unix only when the backend really runs in bound WSL. |
| Concurrent projects sharing installation | Retain independent sessions and immutable generations; lifecycle mutations serialize at S5 Linux owner. |
| Cancelled persistent lane request | Retain existing abandoned/pending/deadline semantics and S2 work ownership; a Java future cancellation is not Linux closure proof. |
| Pre-install status versus unreachable environment | Use selection-status control without daemon, then explicit S1 enrollment and bound S5 install. Only positive observed/absent can offer setup; unavailable/unqualified/recovery never triggers reinstall. |
| Plugin session closes while daemon is persistently committed | Close own request channels/streams and retain unresolved scope if needed. Do not stop committed installation daemon, replay control or take another client/peer lease. |

**Invariants to preserve**

- The daemon owns stores; existing IPC methods/payloads and human workflow approval semantics remain authoritative. [[c1]]
- Only the Story's approved HLD contracts are implemented; sibling designs and native support remain separate gates. [[c2]]
- Current DaemonRpc DTO/error/written semantics, off-EDT single-flight lifecycle/consent and qualified native Linux/macOS paths stay intact. [[c3]]
- Apply approved HLD r4 role/mode/scoped ownership and shared schema boundaries. Installer control is not application authority; lifecycle completion is not published delivery. Native evidence remains unverified and no WSL destructive cleanup is enabled. [[c90]]

## 7. Test strategy

**Test framework:** `Existing Kotlin JUnit/Gradle plugin suites plus repository node:test *.test.ts backend/packaging contracts. No new test framework. Native Windows ZIP/IDE/JBR and WSL backend evidence are required; mocked transport does not prove packaged native behavior.`

**Test levels**

- **contract** — Use shared vectors and current array/null/result.error/written/approval states with strict bounded decode.
  - Subjects: `contract: JetBrains WSL codecs preserve DaemonRpc result semantics`
  - Fixtures: `Independent Node/JVM golden vectors, same existing DaemonRpc/DaemonResult inputs and malformed/version/context cases.`
- **integration** — Ensure unavailable/mismatch never reaches native Node or ABSENT auto-provision, and work remains off EDT/single-flight.
  - Subjects: `integration: JetBrains WSL routing gates native resolver and silent setup`
  - Fixtures: `Injected current lifecycle/provisioner/gateway seams, thread/consent/install sentinels and multi-project contexts.`
- **live** — Install actual ZIP and use settings/select/setup/register/index/query/workflow/user approval/reconnect in Windows IDE.
  - Subjects: `live: packaged JetBrains Windows WSL user journey`
  - Fixtures: `Exact IDE/JBR/plugin/launcher/schema fingerprints, isolated Windows profile and qualified WSL backend; Linux remote-backend mode separately exercised.`
- **integration** — Stress blocked pipes, persistent lanes, slow stderr, partial writes, project close/reload/context switch and recovery.
  - Subjects: `integration: JetBrains WSL cancellation and disposal join owned work`
  - Fixtures: `Owned JVM/host workers and S2 Linux actor fixtures; timeouts/unresolved receipts, no UI blocking or PID-kill fallback.`
- **integration** — Run existing Unix RPC/gateway/runtime resolver/lifecycle/asset tests with packaged resource verification.
  - Subjects: `integration: JetBrains WSL package preserves native Linux and macOS clients`
  - Fixtures: `Current JUnit/Gradle tests and backend node:test asset contracts; native behavior verified on affected platform.`
- **contract** — Cross-decode exact schemas and map setup/recovery truthfully.
  - Subjects: `contract: JetBrains consumes r4 status operation and failure vectors`
  - Fixtures: `Independent Node/JVM shared vectors for observed absent versus unavailable/stopped, terminal-required, possible-write/pending/completed/not-recorded/mismatch and current-versus-origin generation.`
- **integration** — Prove control works without daemon and disposal/reload cannot replay effects or kill committed daemon.
  - Subjects: `integration: JetBrains bootstrap setup and uncertain operations preserve ownership`
  - Fixtures: `Authenticated no-socket status/enrollment/install fixture, new context consent, two operation results separated by reconnect/restart, and effect/daemon-survival sentinels.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `contract: JetBrains WSL codecs preserve DaemonRpc result semantics`, `integration: JetBrains WSL routing gates native resolver and silent setup`, `live: packaged JetBrains Windows WSL user journey`, `contract: JetBrains consumes r4 status operation and failure vectors`, `integration: JetBrains bootstrap setup and uncertain operations preserve ownership` |
| `ac2` | `live: packaged JetBrains Windows WSL user journey`, `integration: JetBrains WSL cancellation and disposal join owned work`, `contract: JetBrains consumes r4 status operation and failure vectors`, `integration: JetBrains bootstrap setup and uncertain operations preserve ownership` |
| `ac3` | `integration: JetBrains WSL package preserves native Linux and macOS clients` |

## 8. Alternatives considered

### 8.1 a1: JVM adapters over shared WSL protocol assets — **CHOSEN**

Inject a WSL DaemonRpc/control/session implementation while retaining current JetBrains features and results.

Use checked sc1–sc6 schemas/golden vectors, JVM-owned private child handles and bounded stream adapters. Choose WSL routing before native Node provisioner/Unix-only construction. Keep current gateway DTOs/array/null/error handling, off-EDT lifecycle/consent and project-scoped reconnect state. Apply all exact approved HLD r4 contracts: independent non-daemon control, isolated actual candidate execution, typed historical status/inspection, persistent-owner commit, shared wire/errors and receipt-gated delivery as relevant to this Story. No implementation or native pass is implied.

### 8.2 a2: One isolated gateway per complete request

Use independently owned WSL sessions per unary call or stream with no client session reuse.

Keep sc4/sc6 and same DaemonRpc results, but create a new bounded private gateway for each call/stream, keeping a stream's actor until confirmed closure. Every invocation independently validates profile/context and cannot inherit authority.

**Rejected because:** Per-call gateways can satisfy retained authority but add repeated admission and transient process/supervisor lifetimes across multi-call views/subscriptions. Choose shared verified session/lane adapters with fresh authority on reconnect and joined disposal.

## 9. UX

- [UX mock](docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S007/ux-mock.html)

## 10. References

- **[[c1]]** `convention` `AGENTS.md`
- **[[c2]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/HLD.md`
- **[[c3]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGateway.kt`
- **[[c4]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGatewayService.kt`
- **[[c5]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/UnixSocketDaemonRpc.kt`
- **[[c6]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/lifecycle/DaemonLifecycleService.kt`
- **[[c7]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/lifecycle/ScriptDaemonProvisioner.kt`
- **[[c8]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/lifecycle/DaemonLifecycleCommandRunner.kt`
- **[[c9]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/lifecycle/DefaultPrivateNodeProvisioner.kt`
- **[[c10]]** `analyze-bundle` `Design-all-first s7 analyzer discovery` — "Client analyzer profiles UnixSocketDaemonRpc/PersistentDaemonLane, ScriptDaemonProvisioner, DaemonLifecycleService and locates DaemonRpc/DaemonLifecycleCommandRunner. Current source confirms Unix RPC "
- **[[c11]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S007/evidence/design-self-check-2026-12-06.json`
- **[[c12]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DEF.md`
- **[[c13]]** `doc` `docs/testing.md`
- **[[c14]]** `doc` `https://www.jetbrains.com/help/idea/how-to-use-wsl-development-environment-in-product.html`
- **[[c90]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/HLD.md`
- **[[c91]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-CORRECTIONS.md`
- **[[c92]]** `analyze-bundle` `s1`
- **[[c117]]** `code` `src/shared/source-routing.ts`
- **[[c118]]** `code` `src/shared/source-actor-client.ts`
- **[[c119]]** `code` `src/shared/ipc-client.ts`
- **[[c120]]** `code` `vscode-plugin/src/daemon/controller.ts`
- **[[c121]]** `code` `src/workflow/gates.ts`
