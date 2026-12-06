<!-- insrc:artifact LLD-b96c401021db48d8-s6 -->

# LLD: STORY-b96c401021db48d8-s6 — Use the WSL daemon from the terminal, MCP and VS Code

## Summary

**Epic:** `deliver-native-windows-daemon`
**HLD base run:** `wf-1796558545119-j0ohty`
**HLD effective hash:** `5a34b3c69ee4...`

S6 connects terminal, MCP and VS Code to the same selected WSL installation. It adapts current discovery, lifecycle, repository and workflow UI paths while showing unavailable, mismatched and recovery states truthfully. It supports both a Windows extension host using the gateway and a WSL extension host using guarded Linux IPC.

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
- `s7`: JVM process/stream adapter and packaged JetBrains discovery/control/settings/reconnect implementation. It consumes the same profile, location and transport contracts without introducing a client-owned store or release selector. Implement the same wire/status/query/error and lifetime contract in JVM/packaged assets, with off-EDT disposal and context-scoped single flight. No independent schema, release selector or unknown-absence fallback.
- `s8`: Exact artifact/environment qualification aggregation, negative/native failure matrix, compatibility signoff and the external cleanup-contract reconciliation handoff. S6/S7 private UI details are evidenced rather than adopted as shared architecture. Own separate delivery-id journal/finalizer/status/receipt, native full candidate proof, real approval snapshot and receipt-last publication. Workflow completion and delivery readiness are distinct; downstream release/cleanup owners consume published proof. No generic approval hook, BUILD payload rewrite, approval automation or production key. — owns `sc7`

## 2. Contract details

**Surface level:** internal

### 2.1 `createDaemonLifecycleController`

```typescript
function createDaemonLifecycleController(deps: ControllerDeps): DaemonLifecycleController;
```

**Parameters:**
- `deps: ControllerDeps` — Existing runner/paths/client seam, with private WSL adapters selected from one validated immutable profile context.

**Returns:** `DaemonLifecycleController` — Existing isInstalled/install/run shape and LifecycleResult. Failures resolve truthful errored results; installed-state boolean is not authority to install.

**Preconditions:**
- Select the execution host and explicit S1 profile before local path probes, Bash/Node resolution or auto-setup.
- Only a separately verified sc6 status of absent may offer installation; unavailable/wrong-context/unqualified/recovery states cannot enter that path.
- Keep this existing API shape. WSL execution-host selection occurs before native runtime/source routing; use exact S3 openWslSession/WslByteChannel adapter and S5 tagged status/inspection, never fake native-Windows runtime/root or private wire variants.

**Postconditions:**
- Windows operations use sc4/sc6, WSL-native operations use admitted Linux paths. No Windows-side store or Linux selector access.
- Preserve native Linux/macOS caller behavior and no-throw lifecycle result contract.
- Only positive current sc6 observed/absent status plus intended-context consent may enroll/install. Possibly-written control uses retained original operation id/input/origin generation; not-recorded/unavailable is not replay permission. Normal disposal closes request scope, not committed installation daemon.

### 2.2 `sourceDaemonRoute`

```typescript
function sourceDaemonRoute(paths: DaemonPaths): Promise<{ launchRoot: string; controlRoot: string } | undefined>;
```

**Parameters:**
- `paths: DaemonPaths` — Existing native path adapter; WSL routing occurs before interpreting Linux roots as Windows paths.

**Returns:** `Promise<{ launchRoot: string; controlRoot: string } | undefined>` — Existing authenticated Linux route in a Linux execution host, or native absence. A WSL mismatch is a structured availability failure at the selected adapter, never a legacy path fallback.

**Preconditions:**
- The Windows WSL branch uses sc6/sc4 and never lstat/existsSync on a returned Linux path as local Windows storage.
- Keep this existing API shape. WSL execution-host selection occurs before native runtime/source routing; use exact S3 openWslSession/WslByteChannel adapter and S5 tagged status/inspection, never fake native-Windows runtime/root or private wire variants.

**Postconditions:**
- No separate host parser of source journal or bundled Bash execution on Windows.
- Current selected launch/control/MCP wrapper distinction survives rollback.
- Only positive current sc6 observed/absent status plus intended-context consent may enroll/install. Possibly-written control uses retained original operation id/input/origin generation; not-recorded/unavailable is not replay permission. Normal disposal closes request scope, not committed installation daemon.

## 3. Data model changes

### 3.1 `Per-operation client context and selection UI` — new

Proposed vscode-plugin/src/daemon/wsl-context.ts consumes S1 records and maintains internal states unbound/verifying/ready/stopped/unavailable/wrong-context/unqualified/recovery-required. An explicit current-user profile selection is stored per workspace/project locator; no first/default distro or Windows HOME-derived Linux root. Show distribution/user and actual availability, not low-level runtime inventory. Select/change profile with keyboard-accessible native picker/settings; a change applies to new operations only, cancels/drains or retains old sessions under S2 and invalidates stale requests/results by generation. Concurrent windows may share installation but retain distinct client sessions and per-activation contexts. Existing setup consent covers only the intended installation/context; changing context does not silently reuse consent to adopt another install. Invalid/unavailable context keeps configuration and pending workflow content; no empty list, false installed-state absence or automatic reinstall. S3 factory returns no writable application channel before hello validates current context/mode/authority/executor; host child-start/readiness is insufficient. Adapt existing Socket/JVM stream seam privately with generated shared Node/JVM assets and bounded writes/readers/close joins.

**Call sites:**
- `vscode-plugin/src/daemon/controller.ts`
- `vscode-plugin/src/daemon/paths.ts`
- `vscode-plugin/src/extension.ts`

### 3.2 `Transport, lifecycle and repository adapters` — invariant-change

Wire Windows activation, lifecycle commands, status, registration, unary/stream clients and all daemon-backed panels through the same sc4 session factory and sc6 owner; controller APIs remain compatible. isInstalled remains a display projection; automatic policy additionally requires a verified absent status from the selected environment. Distinguish timeout/context failure/uncertain-after-write from stopped/not installed. Windows VS Code extension-host Node is the IDE's host runtime, not a daemon runtime and is never used to load Linux native modules. Linux WSL extension hosts may use Unix IPC only after S1 installed admission. Identify actual execution host through VS Code APIs rather than UI OS/URI text; mixed/multi-root contexts are partitioned by installation/profile or refused explicitly. S4 maps declared locator fields before repo.add; do not use Windows path.resolve on a Linux repository or inspect stores. Preserve result/error/subscription/cancellation semantics and exactly-once user-triggered workflow approval; daemon still classifies pending/approved/withheld. Consume HLD r4 tagged WslStatusResultV1 rather than infer absence from isInstalled=false, missing active fingerprint, stopped intent, Process.exit or timeout. Unbound selection can read fixed-bootstrap status without daemon; explicit intended-context consent calls S1 enrollment before any S5 mutation. Empty enrolled anchor is not a running application. Installed running/stopped observations are distinct from intent and unavailable/recovery. Use exact requestId correlation versus retained operation UUID/inputDigest/origin generation for inspect-operation after possible writes, including after a newer command or restart. No replay from not-recorded, tombstone, unavailable or mismatch. Installer/control authority cannot execute application code; actual packaged fixture journeys use S1 signed qualification grant and production requires distinct activation. Decoder errors use exact S3 code/cause registry including terminal-required; do not invent codes or downgrade recovery to absent. Pipeline/Story completion is not delivery readiness; clients consume S1/sc6 availability and do not import S8 ledger/receipt implementation.

**Call sites:**
- `vscode-plugin/src/daemon/controller.ts`
- `vscode-plugin/src/daemon/paths.ts`
- `vscode-plugin/src/workspace/registrar.ts`
- `vscode-plugin/src/extension.ts`

### 3.3 `Terminal and MCP packaging/registration` — new

Package authenticated host wrappers and checked shared schema/protocol assets for terminal/rpc/mcp/control modes; no ambient Windows Node/bash or native daemon is required. Windows terminal wrapper consumes S3's qualified console/Linux-PTY mode, relays only decoded terminal bytes and restores terminal state on cancel/failure. WSL-native scripts retain their installed guard. Windows coding-assistant MCP configuration invokes the packaged host wrapper with separate argv/profile/mcp mode; WSL-local configuration uses the installed Linux wrapper. Set INSRC_REPO only from S4 canonical path in the bound environment; no default cwd/home or global string replacement. Existing JSON/TOML writers merge only this plugin's owned server entry atomically, preserve unrelated user configuration/comments where supported, validate encoding/quoting/permissions and roll back or report uncertain publication. Verify actual packaged VSIX assets and terminal/MCP launch from a clean install, not checkout paths. Private hello never reaches MCP stdout; tool inventory/result/error/approval interaction remains current.

**Call sites:**
- `vscode-plugin/src/hosts/mcp-writer.ts`
- `vscode-plugin/src/hosts/toml-mcp-writer.ts`
- `src/bin/insrc-mcp.ts`
- `src/cli/index.tsx`

### 3.4 `Reconnect, commands and user-visible outcomes` — new

Treat a new hello/boot/release/generation as a new session. Drain old streams/ownership through sc3/sc4, retain submitted mutation ids and inspect sc6 outcomes rather than replaying writes or approving again. Read-only subscriptions may re-establish only through their existing verified snapshot/cursor rules; otherwise show refresh-required and retain last data as stale. Failed WSL access shows Retry/Choose environment/Details; valid absent may show Install after consent; unresolved control shows Inspect recovery, never a fake Start success. Disposal/extension reload closes owned host handles and observes Linux closure or a visible unresolved recovery state; plugin uninstall removes its own registration assets only and does not implicitly destroy the daemon, user state or another client session. Native Linux/macOS package/runtime behavior remains under existing regressions; deprecated insrc-ide gets no gate. Scope-aware close/awaitClosed is for this bootstrap/request connection. An already accepted mutation retains its transaction supervisor and a committed persistent installation daemon survives host/plugin disposal. Record outcome/reference before replacing a session; no UI reload/profile switch kills a remembered PID or reassigns leases. Do not implement a global workflow completion hold or consume sc7 from this earlier Story.

**Call sites:**
- `vscode-plugin/src/daemon/controller.ts`
- `vscode-plugin/src/extension.ts`
- `vscode-plugin/src/daemon/subprocess.ts`
- `src/bin/insrc-mcp.ts`

## 4. Diagrams

- [Component dependencies](docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S006/component-dependency.html)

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
- **Selected WSL context is unreachable, mismatched or unqualified** (recoverable)
  - Detection: Shared context/status/hello verifies unavailable/wrong-context/unqualified before legacy host path/install probes.
  - Response: Keep selected profile and show Retry/Choose environment/Details; do not treat false installed boolean as positive absence.
  - User impact: No silent reinstall, profile switch or Windows runtime fallback.
- **MCP writer or packaged wrapper is invalid or publication is uncertain** (recoverable)
  - Detection: Owned JSON/TOML entry/argument/schema/asset digest and atomic write/read-back validation fail.
  - Response: Preserve unrelated config, report publication/registration failure and inspect before retry; never claim MCP registration complete.
  - User impact: Other tools/config and clean MCP output remain intact.
- **Possibly-written workflow/control request loses its session** (recoverable)
  - Detection: sc4 failure/requestWritten or stale generation/boot is observed with no matching terminal durable result.
  - Response: Retain pending UI/input and inspect sc6/daemon outcome; no duplicate approval or mutation replay.
  - User impact: Work is not fabricated as complete or erased from UI.
- **A local Windows path operation receives a Linux locator** (recoverable)
  - Detection: Execution-host branch and sc5 method-field catalog reject host existsSync/path.resolve on Linux paths or another distro.
  - Response: Route through bound adapter or return unsupported location before IO.
  - User impact: Repositories keep one correct Linux registry identity.
- **Extension reload/dispose cannot prove owned work closed** (recoverable)
  - Detection: Owned session/stream child closure and S2 drain outcome fail or time out.
  - Response: Release only proven host resources, preserve recovery reference and visible unresolved status; do not globally stop WSL/daemon.
  - User impact: Other clients and user data remain intact.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Windows UI with WSL remote extension host | Choose by actual extension execution host; direct Linux IPC still runs S1 installed admission. |
| Multi-root/multi-profile workspace | Partition sessions by immutable installation/generation or refuse mixed scope; no global default context. |
| Verified absent installation | Offer explicit setup only for that validated context and consent; unavailable is a distinct state. |
| Profile changes while work runs | New operations use new selection; old sessions are drained or retained unresolved with stale callbacks ignored. |
| Pre-install status versus unreachable environment | Use selection-status control without daemon, then explicit S1 enrollment and bound S5 install. Only positive observed/absent can offer setup; unavailable/unqualified/recovery never triggers reinstall. |
| Plugin session closes while daemon is persistently committed | Close own request channels/streams and retain unresolved scope if needed. Do not stop committed installation daemon, replay control or take another client/peer lease. |

**Invariants to preserve**

- The daemon owns stores; existing IPC methods/payloads and human workflow approval semantics remain authoritative. [[c1]]
- Only the Story's approved HLD contracts are implemented; sibling designs and native support remain separate gates. [[c2]]
- Existing lifecycle no-throw result mapping, source launch/control distinction, MCP configuration ownership and daemon approval classification remain compatible. [[c3]]
- Apply approved HLD r4 role/mode/scoped ownership and shared schema boundaries. Installer control is not application authority; lifecycle completion is not published delivery. Native evidence remains unverified and no WSL destructive cleanup is enabled. [[c90]]

## 7. Test strategy

**Test framework:** `Existing node:test + node:assert/strict *.test.ts and the owned npm test coordinator under Node22.22.1+ within22.x. Native cases run in the actual Windows VM/WSL context, with backend/pressure/interruption fixtures on the WSL Linux filesystem; missing access/cases are unavailable, never pass.`

**Test levels**

- **contract** — Positive absence is distinct from unavailable/mismatch/unqualified/recovery and old-generation callbacks.
  - Subjects: `contract: VS Code WSL context states cannot trigger fallback setup`
  - Fixtures: `Injected existing controller/paths/client seams, fake context/control outcomes and independent install-invocation sentinel.`
- **integration** — Validate MCP JSON/TOML owned entry/argv/profile, declared path mapping, unary/stream/cancel and no duplicate approval.
  - Subjects: `integration: terminal MCP and VS Code use one WSL location and owner`
  - Fixtures: `Packaged wrapper/schema fixtures, unrelated host config, canonical repo/daemon method vectors and current approval/withheld payloads.`
- **live** — Actual VSIX install/selection/setup/registration/index/query/workflow/user approval and native terminal/MCP modes.
  - Subjects: `live: packaged Windows terminal MCP and VS Code WSL journey`
  - Fixtures: `Windows-native extension host and WSL remote extension host, isolated profiles, real packaged launchers, WSL backend fixtures and actual S1–S5 evidence.`
- **integration** — Exercise reload/profile change/update/WSL loss and requests after possible write; preserve stale UI and inspect durable outcome.
  - Subjects: `integration: VS Code WSL reconnect and disposal preserve uncertain outcomes`
  - Fixtures: `Owned process/stream fixtures, mutation/approval counters and unresolved S2 receipt cases; no automatic replay.`
- **integration** — Run current native controller/paths/writer/registration/runtime-boundary/package suites.
  - Subjects: `integration: WSL client assets preserve native terminal MCP and VS Code behavior`
  - Fixtures: `Actual package inventories and Linux/macOS runtime evidence where changed; deprecated IDE fork excluded.`
- **contract** — Cross-decode exact schemas and map setup/recovery truthfully.
  - Subjects: `contract: VS Code consumes r4 status operation and failure vectors`
  - Fixtures: `Independent Node/JVM shared vectors for observed absent versus unavailable/stopped, terminal-required, possible-write/pending/completed/not-recorded/mismatch and current-versus-origin generation.`
- **integration** — Prove control works without daemon and disposal/reload cannot replay effects or kill committed daemon.
  - Subjects: `integration: VS Code bootstrap setup and uncertain operations preserve ownership`
  - Fixtures: `Authenticated no-socket status/enrollment/install fixture, new context consent, two operation results separated by reconnect/restart, and effect/daemon-survival sentinels.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `contract: VS Code WSL context states cannot trigger fallback setup`, `integration: terminal MCP and VS Code use one WSL location and owner`, `live: packaged Windows terminal MCP and VS Code WSL journey`, `contract: VS Code consumes r4 status operation and failure vectors`, `integration: VS Code bootstrap setup and uncertain operations preserve ownership` |
| `ac2` | `live: packaged Windows terminal MCP and VS Code WSL journey`, `integration: VS Code WSL reconnect and disposal preserve uncertain outcomes`, `contract: VS Code consumes r4 status operation and failure vectors`, `integration: VS Code bootstrap setup and uncertain operations preserve ownership` |
| `ac3` | `integration: WSL client assets preserve native terminal MCP and VS Code behavior` |

## 8. Alternatives considered

### 8.1 a1: Inject profile-aware transport and control adapters — **CHOSEN**

Keep existing CLI/MCP/VS Code features and inject shared WSL session/control/path adapters at their current seams.

Use a single immutable selected profile per operation/session. On Windows route current controller/client/host-registration paths through sc4/sc6 and map declared paths through sc5; inside WSL use guarded Linux entry/direct IPC. Add compact profile selection and truthful pending/unavailable/recovery UI states without changing workflow approval semantics. Apply all exact approved HLD r4 contracts: independent non-daemon control, isolated actual candidate execution, typed historical status/inspection, persistent-owner commit, shared wire/errors and receipt-gated delivery as relevant to this Story. No implementation or native pass is implied.

### 8.2 a2: Separate WSL client controller implementations

Provide a WSL implementation of each current client seam and choose it once at activation.

Keep all shared sc1–sc6 contracts and public APIs. Build WSL-specific controller/registrar/MCP wrappers alongside native adapters, selecting them at activation from execution host and an explicit enrolled profile.

**Rejected because:** Separate WSL feature controllers duplicate existing lifecycle/registrar/result integration. Inject exact shared transport/status/inspection adapters at existing seams to preserve all feature paths and reduce protocol divergence; native packaged proof remains required.

## 9. UX

- [UX mock](docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S006/ux-mock.html)

## 10. References

- **[[c1]]** `convention` `AGENTS.md`
- **[[c2]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/HLD.md`
- **[[c3]]** `code` `vscode-plugin/src/daemon/controller.ts`
- **[[c4]]** `code` `vscode-plugin/src/daemon/paths.ts`
- **[[c5]]** `code` `vscode-plugin/src/daemon/subprocess.ts`
- **[[c6]]** `code` `vscode-plugin/src/extension.ts`
- **[[c7]]** `code` `vscode-plugin/src/hosts/mcp-writer.ts`
- **[[c8]]** `code` `vscode-plugin/src/hosts/toml-mcp-writer.ts`
- **[[c9]]** `code` `vscode-plugin/src/workspace/registrar.ts`
- **[[c10]]** `code` `src/bin/insrc-mcp.ts`
- **[[c11]]** `code` `src/cli/index.tsx`
- **[[c12]]** `analyze-bundle` `Design-all-first s6 analyzer discovery` — "Seven-probe client analysis locates createDaemonLifecycleController/DaemonLifecycleController and path selection through sourceDaemonRoute/selectedControlRoot/selectedMcpRoot. Current controller uses "
- **[[c13]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S006/evidence/design-self-check-2026-12-06.json`
- **[[c14]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DEF.md`
- **[[c15]]** `doc` `docs/testing.md`
- **[[c16]]** `doc` `https://code.visualstudio.com/api/advanced-topics/extension-host`
- **[[c17]]** `doc` `https://code.visualstudio.com/docs/remote/wsl`
- **[[c90]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/HLD.md`
- **[[c91]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-CORRECTIONS.md`
- **[[c92]]** `analyze-bundle` `s1`
- **[[c120]]** `code` `src/shared/source-routing.ts`
- **[[c121]]** `code` `src/shared/source-actor-client.ts`
- **[[c122]]** `code` `src/shared/ipc-client.ts`
- **[[c123]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGatewayService.kt`
- **[[c124]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/lifecycle/DaemonLifecycleService.kt`
- **[[c125]]** `code` `src/workflow/gates.ts`
