<!-- insrc:artifact LLD-b96c401021db48d8-s4 -->

# LLD: STORY-b96c401021db48d8-s4 — Use the full backend workload on the WSL filesystem

## Summary

**Epic:** `deliver-native-windows-daemon`
**HLD base run:** `wf-1796558545119-j0ohty`
**HLD effective hash:** `5a34b3c69ee4...`

S4 qualifies the full backend inside WSL and gives Windows clients one canonical Linux repository identity. It maps only declared path fields, verifies real filesystems and exercises indexing, persistence, providers and workflows. Unqualified managed-temp deletion remains unavailable even when generic Linux cleanup exists.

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
**Owns:** `sc5` (Repository identity and client path translation)
**Consumes:** `sc1` (WSL environment and installation binding), `sc2` (Runtime, release provenance and qualification identity), `sc3` (Linux actor and operation lifetime), `sc4` (Host gateway and local IPC session)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: WSL availability and exact native-profile inventory, Windows per-user enrollment/probe details, Linux runtime/native-load/build qualification and private binding storage. It defines cross-cutting environment/evidence identities used by every later Story; it does not create daemon RPC or installation transaction ownership. Own separate selection/enrollment snapshots and idempotent private anchor reservation before payload install; exact immutable subject/policy and distinct installer/qualification/activation signature codecs/verifiers. Enrollment/runtime/probe internals remain private; no S3 dependency or full controller implementation. — owns `sc1`, `sc2`
- `s2`: Kernel capability and boot/incarnation verification, Linux supervisor/subreaper behavior, gateway-versus-daemon handle distinctions and drain evidence. Its process implementation stays private; downstream code sees retained lifetime references and explicit unresolved outcomes. Own request/transaction/installation scope capabilities, persistent ownership COMMIT/receipt and interrupted handoff reconciliation. Signal/supervisor implementation remains private; S5 chooses intent/selection and transaction ordering. — owns `sc3`
- `s3`: Windows argv launch and WSL bootstrap/Unix gateway internals, control framing, peer verification and RPC/MCP/terminal transport modes. Public session semantics are shared; no client implementation or storage access belongs here. Own exact open/admit/channel/close port, mode-state admission table, shared failure/cause registry, terminal/control byte framing and generated Node/JVM vectors. S5 composes its logical command codec/handler onto S3 framing after that Story lands; S3 never imports the later S5 schema/implementation; no live daemon prerequisite on fixed control admission. — owns `sc4`
- `s5`: Authenticated source/managed installer routing, transactional activation/update/rollback/recovery, Windows-facing setup wrappers and exact durable outcome decoding. The Linux journal implementation remains private and host clients cannot become a second release authority. Own authoritative status/inspect-operation producer, operation-id ledger/tombstones, exact input digest and source/managed transaction integration including commit-before-success. New Linux managed activation and WSL promotion adapter are explicit delivery work; operation ledger internals and signing/release invocation remain private. — owns `sc6`
- `s6`: Terminal/MCP packaging and registration plus VS Code Windows/remote-host integration, context selection, file-link mapping and native user-flow evidence. It implements shared contracts and cannot own a shared transport contract needed by the independent JetBrains branch. Implement shared factory/codecs/status/query/error semantics in terminal/MCP/VS Code host adapters; explicit enrollment/setup consent, truthful delivery state and no mutation replay. No independent transport/status schema or daemon runtime on ambient Windows Node.
- `s7`: JVM process/stream adapter and packaged JetBrains discovery/control/settings/reconnect implementation. It consumes the same profile, location and transport contracts without introducing a client-owned store or release selector. Implement the same wire/status/query/error and lifetime contract in JVM/packaged assets, with off-EDT disposal and context-scoped single flight. No independent schema, release selector or unknown-absence fallback.
- `s8`: Exact artifact/environment qualification aggregation, negative/native failure matrix, compatibility signoff and the external cleanup-contract reconciliation handoff. S6/S7 private UI details are evidenced rather than adopted as shared architecture. Own separate delivery-id journal/finalizer/status/receipt, native full candidate proof, real approval snapshot and receipt-last publication. Workflow completion and delivery readiness are distinct; downstream release/cleanup owners consume published proof. No generic approval hook, BUILD payload rewrite, approval automation or production key. — owns `sc7`

## 2. Contract details

**Surface level:** internal-shared

### 2.1 `WslRepoLocationV1`

```typescript
interface WslRepoLocationV1 {
 readonly version: 1;
 readonly profileId: string;
 readonly bindingGeneration: number;
 readonly installationId: string;
 readonly linuxCanonicalPath: string;
 readonly windowsLocator?: string | undefined;
 readonly ideLocator?: string | undefined;
}
```

**Returns:** `WslRepoLocationV1` — Exact HLD r4 sc5 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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

### 2.2 `WslWorkloadCapabilityV1`

```typescript
interface WslWorkloadCapabilityV1 {
 readonly name: string;
 readonly state: 'qualified' | 'unavailable' | 'failed';
 readonly evidenceReference: string;
}
```

**Returns:** `WslWorkloadCapabilityV1` — Exact HLD r4 sc5 contract. Serialized values/references are not independent execution, signal, peer, release or approval authority.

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

### 3.1 `Guarded candidate workload and final evidence subject` — new

Consume S1 r4 application admission, not installer/control authority: actual packaged daemon/provider/workflow/tool paths may execute under a valid signed qualification grant only inside its exact private qualification installation/harness/fixture namespace. Production/user stores remain denied without distinct activation authority. This is real guarded execution, not a probe-only bypass or an environment flag. Observe current S2/S3 owner/peer authority for daemon IPC and retain installed direct-WSL entry guards. S4 emits per-case sc2 evidence over exact source/runtime/native/schema/output/environment subjects; stable fingerprint exclusions never waive live path/mount/boot/owner verification. Early S1/S4 partial reports do not establish complete delivery; changed final S5–S7 outputs require affected case reruns by S8 against the frozen final subject. Keep fixtures on verified Linux ext4 and provider work serial, with synthetic isolated credential state and no automatic real artifact approval. sc5 path/capability types remain unchanged; no grant/status/gateway reimplementation belongs here.

**Call sites:**
- `src/db/repos.ts`
- `src/indexer/watcher.ts`
- `AGENTS.md`

### 3.2 `Canonical repository location and path-field catalog` — new

Proposed src/shared/wsl-repo-location.ts implements sc5; one admitted location references exactly one sc1 generation/installation and one canonical Linux repository root. Optional Windows UNC and IDE URIs are reversible presentation/transport locators, never extra registry rows. Initial accepted Windows forms are qualified \\wsl.localhost or \\wsl$ locators for the bound distro; remote IDE locators must carry the bound authority. Reject another distro/share, device paths, drive-letter/DrvFS input, invalid URI escapes, NUL/control/ambiguous dot segments and double decoding. Linux daemon resolves actual realpath with opened-directory/mount checks and verifies membership/closure. Unicode/case follow Linux identity; aliases resolve before registry comparison. A versioned method+field-path catalog translates only real path fields (including repo.add params.path and verified repo-scoped tool fields), never recursive arbitrary strings, prompts, SQL, JSON documents or credentials. Unsupported methods with undeclared path semantics refuse mapping explicitly. Return paths map back only for presentation; opaque payloads and daemon entity IDs stay unchanged. Registry membership still originates exclusively from repo.add IPC; no client/storage auto-allocation.

**Call sites:**
- `src/db/repos.ts`
- `src/indexer/watcher.ts`
- `AGENTS.md`

### 3.3 `Required backend capability evidence` — new

Proposed src/shared/wsl-workload-capabilities.ts emits sc5 qualified/unavailable/failed entries, each with exact sc2 run/case evidence and no secrets. Build an explicit required/optional product-path inventory from existing registries/tool declarations before qualification; a required missing prerequisite or skipped test blocks complete support. Use disposable WSL Linux-filesystem repositories, graph/vector/config/session roots and fixtures. Exercise every shipped language parser, dependency closure, incremental changes/rename/delete/restart, watcher bursts/rescan fallback and LMDB/Lance persistence through daemon IPC; DuckDB remains in-memory query only. Store reopen and restart must retain results and sole-owner admission, not read live DBs from clients. Include spaced/Unicode/symlink/mount-substitution paths, output fingerprint checks and indexing queue/provider serialization. Existing watched volumes/inotify limits are observed, not silently changed globally; data-driver/tool behavior is separately inventoried and required cases cannot disappear as optional.

**Call sites:**
- `src/db/repos.ts`
- `src/indexer/watcher.ts`
- `src/daemon/queue.ts`
- `src/daemon/managed-temp-policy.ts`

### 3.4 `Provider, credentials and workflow execution context` — invariant-change

All provider/tool executable resolution and authentication occur in the bound Linux user context. Use local-only embeddings and configured Ollama endpoint reachable from WSL, and authenticated claude/codex/vibe CLI sessions through CliProvider; never copy Windows tokens/keyrings or add cloud REST. Capture executable/version/capability and authorization-availability status without secret contents. Local Ollama on Windows or another configured address requires an explicit endpoint and actual WSL connectivity/identity qualification; localhost equivalence is never assumed. Exercise synthetic-key credential persistence in isolated qualified keyring/D-Bus contexts, real serial LLM analysis/tracked-workflow cases under explicit live opt-in, and S2 cancel/drain on process/provider stall/WSL loss. Run live provider tests serially; summary lane yields to index lane as today. Test workflow state continuity with fixture-ledger/approval instrumentation; no agent self-approves real artifacts. Private source/client adapters still communicate only through daemon IPC.

**Call sites:**
- `src/agent/providers/cli-provider.ts`
- `src/agent/providers/ollama.ts`
- `src/daemon/queue.ts`
- `AGENTS.md`

### 3.5 `WSL destructive-cleanup refusal` — invariant-change

Add deployment-profile refusal at the actual managed-temp authority/remover/native admission boundary before destructive work, not just UI or scheduler suppression. A WSL kernel/context or uncertain WSL profile cannot reuse ordinary Linux ext4 approval, copied authority records or old NTFS claims. Observation/pressure reporting may return truthful availability; pins, leases, unresolved claims and recovery records stay protected and unmodified on refusal. Do not redesign containment/retention/progress or qualify deletion in S4. Keep hourly/configurable retention, strictly greater-than85percent policy, writer/owner protections and supported non-WSL Linux/macOS behavior unchanged. Only the cleanup owner's separately revised and approved contract plus its exact deployment qualification may later enable cleanup; S8's handoff itself always has destructiveCleanupQualified:false.

**Call sites:**
- `src/daemon/managed-temp-policy.ts`
- `src/shared/managed-temp-authority.ts`
- `src/shared/managed-temp-ext4.ts`

## 4. Diagrams

- [Sequence diagram](docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S004/sequence-diagram.html)

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc5` | implements | Implement the exact approved HLD r4 sc5 within this Story; details below specify its producer behavior. No sibling contract or implementation is adopted. |
| `sc1` | consumes | Consume the exact approved HLD r4 sc1 without redefining its owner. Role/mode admission, context snapshots, scopes, wire/status/query and grant policy remain those of the owning Story; do not infer implementation from its draft. |
| `sc2` | consumes | Consume the exact approved HLD r4 sc2 without redefining its owner. Role/mode admission, context snapshots, scopes, wire/status/query and grant policy remain those of the owning Story; do not infer implementation from its draft. |
| `sc3` | consumes | Consume the exact approved HLD r4 sc3 without redefining its owner. Role/mode admission, context snapshots, scopes, wire/status/query and grant policy remain those of the owning Story; do not infer implementation from its draft. |
| `sc4` | consumes | Consume the exact approved HLD r4 sc4 without redefining its owner. Role/mode admission, context snapshots, scopes, wire/status/query and grant policy remain those of the owning Story; do not infer implementation from its draft. |

## 6. Error paths

**Error cases**

- **Native environment or required capability is unavailable** (recoverable)
  - Detection: S1 live observation/policy, required native probe or exact case inventory reports unavailable/failed/mismatched context.
  - Response: Refuse the affected operation, preserve state/evidence and report unavailable. Do not switch distro/user/runtime or count skipped native cases as passed.
  - User impact: The selected environment needs explicit repair/qualification; unrelated work and data stay intact.
- **Locator belongs to another environment or escapes to host/foreign storage** (recoverable)
  - Detection: S4 declared-field parser, bound authority, canonical realpath/actual mount and registry checks reject the locator or observe substitution.
  - Response: Return wrong-context/unsupported-location before registry/IO effects; do not normalize two installations into one repo.
  - User impact: No accidental Windows/other-distro indexing or registry allocation.
- **Unknown path-bearing RPC or opaque content reaches translation** (recoverable)
  - Detection: Versioned method/field catalog has no permitted mapping or expected type; opaque strings include path-like text.
  - Response: Refuse unsupported mapping or leave explicitly opaque payload untouched; never recursively replace arbitrary strings.
  - User impact: Prompts/SQL/credentials/documents keep their content.
- **Required indexing/persistence/watcher/provider/tool path fails** (recoverable)
  - Detection: Exact required capability suite reports missing executable/auth/keyring/model connectivity, stale index, failed persistence or skipped cases.
  - Response: Mark failed/unavailable with evidence; preserve stores/registry and stop complete-support claims. No direct cloud REST or copied credentials.
  - User impact: Partial product coverage is reported honestly.
- **Managed-temp removal attempts to reuse generic Linux evidence in WSL** (recoverable)
  - Detection: Actual authority/remover/native admission detects WSL deployment or missing exact destructive profile, including copied receipts or changed context.
  - Response: Refuse destructive action at the boundary, preserving payload/claims/leases/recovery records; observation may report truthful availability.
  - User impact: WSL backend startup cannot silently enable unqualified deletion.
- **Cancellation occurs during provider/workflow/index work** (recoverable)
  - Detection: S2/S3 cancellation signal and queue/provider lifetime observe ongoing owned work or uncertain durable workflow outcome.
  - Response: Drain serial owned work or retain unresolved evidence; no overlapping provider retries or blind workflow replay.
  - User impact: Cancellation does not discard durable results or strand untracked work.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Unicode, case-sensitive names and several aliases for one canonical repo | Resolve on Linux and register only the canonical Linux path through repo.add; presentation locators remain reversible metadata. |
| Optional prerequisite missing | Name its unavailable capability separately; required paths cannot be relabeled optional. |
| Configured Ollama server runs outside the selected distribution | Verify the explicit endpoint from WSL; do not assume Windows localhost equals Linux localhost. |
| Pressure on a disposable Linux test filesystem | Record real mount/capacity identity and separate control store; unqualified product deletion remains refused. |
| Full workload before production activation | Use matching signed isolated application grant in its private fixture installation. All real guarded workload paths must work while production remains denied; installer role cannot reach the backend. |

**Invariants to preserve**

- The daemon owns stores; existing IPC methods/payloads and human workflow approval semantics remain authoritative. [[c1]]
- Only the Story's approved HLD contracts are implemented; sibling designs and native support remain separate gates. [[c2]]
- Repo membership remains repo.add-only; dependency closure, local embeddings, serial providers and current retention/pressure/protection rules are retained. [[c3]]
- Apply approved HLD r4 role/mode/scoped ownership and shared schema boundaries. Installer control is not application authority; lifecycle completion is not published delivery. Native evidence remains unverified and no WSL destructive cleanup is enabled. [[c90]]

## 7. Test strategy

**Test framework:** `Existing node:test + node:assert/strict *.test.ts and the owned npm test coordinator under Node22.22.1+ within22.x. Native cases run in the actual Windows VM/WSL context, with backend/pressure/interruption fixtures on the WSL Linux filesystem; missing access/cases are unavailable, never pass.`

**Test levels**

- **contract** — Verify canonical locator/field catalog and untouched opaque JSON/SQL/prompt/credential strings.
  - Subjects: `contract: WSL path mapping changes only declared fields`
  - Fixtures: `Independent Unicode/case/URI/UNC/escape/mixed-distro vectors and unchanged current daemon payload fixtures.`
- **integration** — Register only via repo.add, verify dependency closure/index updates and same Linux canonical identity/persistence.
  - Subjects: `integration: WSL repository identity survives aliases watcher changes and reopen`
  - Fixtures: `Disposable supported-language repos, symlink/mount substitution, watcher burst/rename/delete and daemon restart fixtures.`
- **live** — Actual indexing/graph/vector/DuckDB/tools/credentials/Ollama/CLI analysis/workflow/cancel cases pass with exact evidence.
  - Subjects: `live: WSL full backend and serial provider workload matrix`
  - Fixtures: `S1 native filesystem/runtime; isolated stores/keyring and actual authenticated local CLI/Ollama prerequisites; explicit live opt-in, serial provider calls and S2 closure.`
- **integration** — Exercise actual remover/native admission and maintenance paths with copied/stale/wrong-deployment proof; no deletion/claim loss.
  - Subjects: `integration: WSL cleanup rejects generic Linux and NTFS authority`
  - Fixtures: `Disposable protected payloads/claims/leases/recovery records with independent before/after bytes, healthy/pressure/retention cases.`
- **integration** — Run affected storage/watcher/provider/workflow/registry/cleanup regressions on exact outputs.
  - Subjects: `integration: WSL workload integration preserves qualified native backend behavior`
  - Fixtures: `Current Linux/macOS suites, no false pass from required skips or host-mounted backend fixtures.`
- **integration** — Prove actual workload entry routing and no user-store effects before production.
  - Subjects: `integration: WSL full workload uses guarded isolated candidate authority`
  - Fixtures: `Frozen candidate and distinct qualification/production anchors; independent user-store/open sentinels; changed final output/environment evidence negatives.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `contract: WSL path mapping changes only declared fields`, `integration: WSL repository identity survives aliases watcher changes and reopen`, `live: WSL full backend and serial provider workload matrix`, `integration: WSL full workload uses guarded isolated candidate authority` |
| `ac2` | `live: WSL full backend and serial provider workload matrix`, `integration: WSL full workload uses guarded isolated candidate authority` |
| `ac3` | `live: WSL full backend and serial provider workload matrix`, `integration: WSL full workload uses guarded isolated candidate authority` |
| `ac4` | `integration: WSL cleanup rejects generic Linux and NTFS authority`, `integration: WSL full workload uses guarded isolated candidate authority` |
| `ac5` | `integration: WSL workload integration preserves qualified native backend behavior` |

## 8. Alternatives considered

### 8.1 a1: Declared path fields and canonical Linux registry — **CHOSEN**

Translate only a versioned catalog of declared path fields into existing Linux canonical repository identities.

Keep current daemon methods/payloads and registry. Validate sc5 locators against bound environment and actual Linux realpath/mounts, translate only declared schema fields, and run the existing workload under explicit capability/evidence reporting. Deploy a lower-level WSL destructive-cleanup refusal until independently qualified. Apply all exact approved HLD r4 contracts: independent non-daemon control, isolated actual candidate execution, typed historical status/inspection, persistent-owner commit, shared wire/errors and receipt-gated delivery as relevant to this Story. No implementation or native pass is implied.

### 8.2 a2: Private locator-reference table at adapters

Use an adapter-local table from scoped locators to canonical Linux paths before calling unchanged daemon APIs.

Keep sc5 canonical Linux identity and public daemon payloads, but persist a private alias table for Windows/remote IDE locators under each profile generation. Revalidate aliases against the actual daemon path on every use; registry remains unchanged.

**Rejected because:** Both options can preserve canonical sc5 identities. A persistent alias table adds stale cross-generation/durable alias state without replacing live canonical/mount validation; choose declared field mapping and authoritative registry identity.

## 9. References

- **[[c1]]** `convention` `AGENTS.md`
- **[[c2]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/HLD.md`
- **[[c3]]** `code` `src/db/repos.ts`
- **[[c4]]** `code` `src/indexer/watcher.ts`
- **[[c5]]** `code` `src/agent/providers/cli-provider.ts`
- **[[c6]]** `code` `src/agent/providers/ollama.ts`
- **[[c7]]** `code` `src/daemon/managed-temp-policy.ts`
- **[[c8]]** `code` `src/shared/managed-temp-authority.ts`
- **[[c9]]** `code` `src/shared/managed-temp-ext4.ts`
- **[[c10]]** `code` `src/daemon/queue.ts`
- **[[c11]]** `convention` `AGENTS.md`
- **[[c12]]** `analyze-bundle` `Design-all-first s4 analyzer discovery` — "Ten-probe S4/S5 analysis profiles repos validation/registration, Watcher, CliProvider and temp-policy explicit scope/eligibility APIs. Current source and AGENTS enforce repo.add-only membership, daemo"
- **[[c13]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S004/evidence/design-self-check-2026-12-06.json`
- **[[c14]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DEF.md`
- **[[c15]]** `doc` `docs/testing.md`
- **[[c90]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/HLD.md`
- **[[c91]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-CORRECTIONS.md`
- **[[c92]]** `analyze-bundle` `s1`
- **[[c118]]** `code` `src/shared/source-routing.ts`
- **[[c119]]** `code` `src/shared/source-actor-client.ts`
- **[[c120]]** `code` `src/shared/ipc-client.ts`
- **[[c121]]** `code` `vscode-plugin/src/daemon/controller.ts`
- **[[c122]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGatewayService.kt`
- **[[c123]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/lifecycle/DaemonLifecycleService.kt`
- **[[c124]]** `code` `src/workflow/gates.ts`
