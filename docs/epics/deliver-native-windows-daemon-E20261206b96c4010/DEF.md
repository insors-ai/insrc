<!-- insrc:artifact DEF-b96c401021db48d8 -->

# Epic: deliver-native-windows-daemon

## Summary

**Flavor:** new-capability

Deliver a complete Windows insrc experience with WSL installed and available and the daemon running inside the selected WSL environment. Build, run and qualify the backend and its simulation on the WSL Linux filesystem, while terminal, coding-assistant and IDE clients reach that same verified installation. Preserve current Linux/macOS behavior and reconcile the dependent cleanup task with the actual WSL deployment before admission.

## Contents

1. [Problem](#1-problem)
2. [Functional requirements](#2-functional-requirements)
3. [Non-goals](#3-non-goals)
4. [Assumptions](#4-assumptions)
5. [Constraints](#5-constraints)
6. [Stories](#6-stories)
7. [References](#7-references)

## 1. Problem

Windows users do not yet have a qualified way to install, reach and maintain the insrc daemon in their WSL environment. The current delivery and client paths do not establish a consistent selected distribution/user, verified runtime and process authority across the Windows/WSL boundary, or evidence that indexing, persistence, workflows and recovery work on the filesystem where the daemon executes. Treating a direct Windows backend or Windows filesystem simulation as the target would leave the requested WSL deployment unverified and carry incompatible assumptions into the dependent cleanup work. [[c1]] [[c4]] [[c15]]

## 2. Functional requirements

- **E20261206b96c4010:FR001** — A Windows user can prepare and select an available supported WSL environment and install the verified Linux daemon/runtime inside it.
- **E20261206b96c4010:FR002** — The daemon executes inside WSL with exact process ownership and authenticated local client access across lifecycle failures and recovery.
- **E20261206b96c4010:FR003** — Windows users can index and query WSL repositories and drive analysis/workflows through terminal, MCP, VS Code and JetBrains clients.
- **E20261206b96c4010:FR004** — Verified install/update/rollback and recovery preserve the selected WSL context, daemon data, configuration and running/stopped intent.
- **E20261206b96c4010:FR005** — The exact Windows/WSL deployment is qualified on its Linux filesystem and its evidence supports a governed reconciliation of the dependent cleanup contract.

**s1:**

- **E20261206b96c4010:S001:FR001** — Windows setup verifies WSL availability and selects the supported distribution, Linux user and daemon runtime explicitly.
- **E20261206b96c4010:S001:FR002** — The daemon build and installed entry points use authenticated Linux runtime and native components inside the selected WSL environment.

**s2:**

- **E20261206b96c4010:S002:FR001** — Lifecycle operations retain the exact daemon incarnation and descendant ownership within its selected WSL context.
- **E20261206b96c4010:S002:FR002** — Cancellation, process failure and WSL interruption produce confirmed cleanup or a guarded unresolved state.

**s3:**

- **E20261206b96c4010:S003:FR001** — Client access is bound to the selected Windows-to-WSL installation, distribution and user context and the verified live daemon and peer.
- **E20261206b96c4010:S003:FR002** — Unary requests, streaming, cancellation and reconnect preserve the existing daemon contract across the host/WSL boundary.

**s4:**

- **E20261206b96c4010:S004:FR001** — Repository indexing, watching, structural and semantic querying and persisted recovery are qualified with repositories and daemon data on the WSL Linux filesystem.
- **E20261206b96c4010:S004:FR002** — Analysis, workflows, credentials, local providers and required tools work in the selected WSL environment with explicit capability outcomes.

**s5:**

- **E20261206b96c4010:S005:FR001** — Windows-facing installation and lifecycle operations select one verified daemon installation in the configured WSL distribution and user context.
- **E20261206b96c4010:S005:FR002** — Update and rollback preserve data and running/stopped intent while activating only an authenticated Linux artifact qualified for that WSL deployment.
- **E20261206b96c4010:S005:FR003** — Uninstall removes only owned application work and installation state, preserving user data and unrelated WSL work by default.

**s6:**

- **E20261206b96c4010:S006:FR001** — Terminal, MCP and VS Code discovery and lifecycle select the same configured WSL installation and repository identity.
- **E20261206b96c4010:S006:FR002** — VS Code and MCP requests, workflow interactions and reconnect remain truthful across Windows/WSL lifecycle changes.

**s7:**

- **E20261206b96c4010:S007:FR001** — The packaged JetBrains plugin installs or discovers and controls the daemon in the selected WSL distribution/user context.
- **E20261206b96c4010:S007:FR002** — JetBrains paths, daemon requests and reconnect remain aligned with the WSL daemon and other current clients.

**s8:**

- **E20261206b96c4010:S008:FR001** — The exact candidate passes installation, backend workload, both IDE clients and recovery qualification inside WSL on the Windows host with fixtures on the WSL Linux filesystem.
- **E20261206b96c4010:S008:FR002** — The cleanup handoff records the delivered WSL environment and requires governed reconciliation of the older native-Windows/NTFS contract before dependent task admission.

## 3. Non-goals

- **Deliver a daemon executing directly as a native Windows process.** — The reviewed deployment requires WSL installed and available and runs the daemon inside WSL. Windows-facing client and launcher integration remains in scope.
- **Use direct Windows filesystem or NTFS fixtures as qualification of the WSL daemon and cleanup behavior.** — The simulation, daemon stores and managed-temp qualification fixtures execute on the WSL Linux filesystem. NTFS, Windows-mounted filesystem and other storage forms need their own explicit scope and qualification.
- **Implement or silently reclassify the existing managed-temp T7 cleanup task within this Epic.** — Its approved native-Windows/NTFS prerequisite must be reconciled through governed design/plan/task revision and human approval before admission; this delivery does not establish NTFS containment.
- **Expand the initial deployment to other host architectures, Windows Server or historical Windows versions.** — The available Windows 11 x64 VM is the initial host for qualification, and each additional host/WSL profile requires its own recorded evidence.
- **Add a remote shared daemon service, change cloud credential ownership or support the deprecated insrc-ide fork.** — This remains local Windows/WSL delivery using the existing provider and current VS Code/JetBrains contracts.

## 4. Assumptions

- `high` The existing Windows 11 x64 VM and installed components are available for WSL preflight. Actual WSL installation/availability, distribution, user, kernel/mode, architecture, free space and Linux filesystem layout will be verified before build qualification. [[c1]]
- `med` The selected WSL mode/distribution must expose the kernel and filesystem capabilities required by the reused Linux daemon. The exact supported WSL profile is established by preflight and design; missing capabilities cause explicit refusal. [[c15]]
- `high` Existing Linux runtime, retained-process and IPC integration surfaces are candidates for reuse inside WSL; they do not themselves prove host-to-WSL integration or WSL deployment qualification. [[c16]]

## 5. Constraints

| ID | Type | Text | Source |
| :--- | :--- | :--- | :--- |
| `k1` | stakeholder | Windows delivery requires WSL installed and available. The daemon executes inside an explicitly selected supported WSL distribution/user context. Record the Windows host, WSL mode/version, Linux kernel/distribution, architecture and filesystem baseline before support claims. | [[c15]] |
| `k2` | invariant | Installed daemon launches use the authenticated release-owned Linux Node 22.22.1 distribution and matching npm inside the selected WSL context. Native dependencies target that Linux runtime. Missing or changed authority refuses launch rather than falling back to ambient Windows or Linux runtimes, another distribution or runtime compilation. | [[c5]] |
| `k3` | invariant | Retain the exact daemon incarnation and owned descendant lifetime within its verified WSL environment. A Windows launcher process identifier is not Linux daemon identity. Stale metadata, denied capabilities, environment restart and interrupted handoff cannot authorize unrelated termination or another store owner; unrelated WSL work remains untouched. | [[c2]] |
| `k4` | contract | Local access binds Windows-facing clients to the intended WSL installation, distribution/user and live daemon/peer authority. Endpoint discovery, caller-supplied identity and remembered process numbers are insufficient. Cancellation, environment loss and reconnect preserve ownership, privacy and refusal on ambiguity. | [[c15]] |
| `k5` | invariant | The daemon inside WSL remains the sole owner of LMDB/Lance and storage mutation. CLI, MCP, VS Code and JetBrains retain the current method names, payloads, streaming, error and cancellation semantics through IPC; neither Windows clients nor host-side integration open daemon stores. | [[c6]] |
| `k6` | contract | Build, daemon storage, managed-temp roots and qualification/simulation fixtures use the selected WSL Linux filesystem. Qualify indexing, graph/vector persistence, watching, analysis/workflows, credentials, local providers and required tools in that environment. Direct Windows filesystem fixtures do not establish this support, and host-mounted filesystem support is never inferred from WSL Linux filesystem results. | [[c15]] |
| `k7` | contract | Installation, start/status/stop/restart, update/rollback and uninstall select one verified WSL daemon installation and preserve stores/configuration and running/stopped intent. Activate only exact authenticated artifacts qualified for that deployment. Missing WSL, stopped/replaced distributions and interrupted operations retain guarded recovery state; uninstall and cleanup do not remove user data, other distributions or unrelated work by default. | [[c7]] |
| `k8` | contract | Both current IDE clients and terminal/MCP entry points discover/install/control the same daemon inside the configured WSL environment, preserve its repository/path identity and report unavailable WSL accurately. Packaged dispatch and runtime assets select that environment without requiring a native Windows daemon runtime. | [[c15]] |
| `k9` | contract | Qualification runs the actual daemon and simulation inside WSL on the Windows host/VM, with workload, pressure and interruption fixtures on the WSL Linux filesystem. Record exact host/WSL/kernel/distribution/user/filesystem and source/runtime/artifact inputs, explicit case outcomes and confirmed cleanup. Another Linux VM, a host Windows filesystem test, a skipped required check or unresolved actors cannot substitute. | [[c15]] |
| `k10` | invariant | Reuse existing Linux daemon/runtime/process/IPC behavior where qualified and preserve supported Linux/macOS lifecycle, delivery, storage and clients. Every later Story assesses the impact of earlier Epic work. Shared tests or prior Linux qualification alone do not enable a WSL deployment. | [[c9]] |
| `k11` | invariant | Cloud model access remains through supported locally installed and authenticated claude/codex/vibe CLI sessions, resolved and qualified for the selected WSL execution context. Embeddings remain local, provider use remains serial, credentials are not copied implicitly across the Windows/WSL boundary and direct cloud LLM REST is not introduced. | [[c6]] |
| `k12` | contract | The current approved managed-temp T7 contract requires native Windows lifecycle and NTFS qualification and is incompatible with this WSL-hosted execution/qualification model. Before T7 admission, reconcile the affected cleanup design/plan/task through governed revision and human approval and record the actual WSL lifecycle/IPC/packaging evidence. WSL filesystem qualification does not prove NTFS containment or activate unqualified destructive cleanup. | [[c4]] |

## 6. Stories

### 6.1 STORY-b96c401021db48d8-s1 — Prepare WSL and the verified Linux daemon runtime

**User value:** `size: L`

A Windows user can identify the supported WSL environment and use the daemon with its verified Linux runtime and required components inside that environment.

**Extends:** [[c5]] [[c15]]

**Acceptance criteria:**

- **ac1:** Given A Windows host with an available supported WSL distribution and recorded host, WSL, kernel, user and filesystem baseline, when the supported build and runtime preparation run inside the selected WSL environment, then all required daemon, parser, storage, credential and executable components build and load there with exact source/runtime/toolchain fingerprints. _(operationalizes `k1`, `k2`, `k9`)_
- **ac2:** Given Missing or unavailable WSL, an unsupported or wrong distribution/user, or a missing, changed or wrong-target runtime, when the user attempts setup or launch, then the operation reports the actual missing capability or mismatch and cannot silently switch distribution, user, runtime or execution environment. _(operationalizes `k1`, `k2`)_
- **ac3:** Given Existing qualified Linux and macOS builds and runtime selection, when WSL delivery support is introduced, then their runtime validation and target behavior retain their established regression evidence. _(operationalizes `k10`)_

### 6.2 STORY-b96c401021db48d8-s2 — Control the exact WSL daemon and its owned work

**User value:** `size: L`

A Windows operator can observe and stop the actual daemon work inside the selected WSL environment without affecting another process, user or distribution.

**Depends on:** `s1`

**Extends:** [[c2]]

**Acceptance criteria:**

- **ac1:** Given A daemon and unrelated processes in the selected WSL distribution, plus another distribution or user context, when an operator captures, observes and stops the daemon after normal operation, stale metadata or target exit, then control stays bound to the verified daemon incarnation and its environment; unrelated work remains untouched and missing authority refuses safely. _(operationalizes `k3`, `k9`)_
- **ac2:** Given Owned daemon work with active descendants and retained state, when cancellation, host launcher loss, daemon failure or WSL interruption occurs, then the recorded ownership is drained and closure is verified, or unresolved ownership remains guarded and cannot be reported as complete cleanup. _(operationalizes `k3`, `k9`)_
- **ac3:** Given Concurrent starts or interrupted recovery with a prior store owner in WSL, when a replacement daemon attempts admission, then only one authorized process becomes the store owner and a Windows launcher process identifier cannot substitute for verified Linux daemon ownership. _(operationalizes `k3`, `k5`)_
- **ac4:** Given Current Linux and macOS lifecycle behavior, when shared lifecycle paths are reused for WSL, then their retained identity, safe termination and shutdown guarantees continue to pass the relevant regressions. _(operationalizes `k10`)_

### 6.3 STORY-b96c401021db48d8-s3 — Reach the WSL daemon through authenticated local access

**User value:** `size: L`

Windows and WSL clients can use the intended daemon with verified authority, while wrong environments, impostors and exited peers cannot acquire that authority.

**Depends on:** `s1`, `s2`

**Extends:** [[c2]] [[c16]]

**Acceptance criteria:**

- **ac1:** Given A supported local client and daemon in the configured Windows/WSL context, when they exchange ordinary and owner-sensitive requests, then the live peer and intended installation/distribution/user authority are verified, and a wrong context, replaced endpoint or forged identity is refused without exposing protected data. _(operationalizes `k4`, `k5`, `k9`)_
- **ac2:** Given Active unary, streaming and cancellable requests across the client/WSL boundary, when messages fragment, a client exits, WSL becomes unavailable or the daemon restarts, then the existing result/error semantics remain accurate, cancellation retains actual work ownership and reconnect cannot inherit authority from an exited or different peer. _(operationalizes `k3`, `k4`, `k5`)_
- **ac3:** Given A process-bound owner in WSL that exits or changes incarnation, when the daemon checks ownership after reconnect or recovery, then it recognizes only the verified owner and preserves unresolved claims without granting unqualified filesystem deletion. _(operationalizes `k3`, `k4`, `k12`)_
- **ac4:** Given Existing Linux and macOS clients and transports, when Windows-to-WSL access is added, then their current methods, payloads, subscriptions and cancellation continue to pass compatibility checks. _(operationalizes `k5`, `k10`)_

### 6.4 STORY-b96c401021db48d8-s4 — Use the full backend workload on the WSL filesystem

**User value:** `size: L`

A Windows developer can index and query a repository in WSL and run analysis and tracked workflows with durable results in the environment where the daemon actually executes.

**Depends on:** `s1`, `s2`, `s3`

**Extends:** [[c2]] [[c6]] [[c15]]

**Acceptance criteria:**

- **ac1:** Given An isolated repository, daemon stores, managed-temp roots and workload fixtures on the selected WSL Linux filesystem, when the user registers and indexes representative supported languages and Unicode/spaced paths, changes files, queries knowledge and restarts the daemon, then the index reflects the changes, graph/vector data survives reopen and repository identity remains scoped to that environment; direct Windows filesystem fixtures do not stand in for these checks. _(operationalizes `k1`, `k5`, `k6`, `k9`)_
- **ac2:** Given An installation in WSL with its isolated credential store, configured local model endpoint and authenticated supported coding CLIs, when the user runs representative analysis and tracked workflows and cancels active provider work, then real results are produced through the existing provider contracts, credentials retain their local authority and cancelled work is drained without direct cloud model REST access. _(operationalizes `k3`, `k6`, `k11`)_
- **ac3:** Given The inventory of required product paths and platform-sensitive tools in the selected WSL environment, when the compatibility suite exercises storage, filesystem, watcher, command, credential and provider behavior, then required cases pass and unsupported optional prerequisites are named; a skipped or failed required path cannot be represented as complete support. _(operationalizes `k6`, `k9`)_
- **ac4:** Given Managed-temp data and unresolved claims before this WSL deployment has its own cleanup qualification, when the daemon starts and performs ordinary maintenance, then unqualified deletion remains unavailable and data and authority records stay protected; a prior Linux or NTFS result cannot enable this deployment by itself. _(operationalizes `k6`, `k12`)_
- **ac5:** Given Existing qualified Linux and macOS backend behavior, when WSL environment and path integration are introduced, then storage, indexing, providers, analysis and workflows retain their relevant compatibility checks and sole-daemon store ownership. _(operationalizes `k5`, `k10`, `k11`)_

### 6.5 STORY-b96c401021db48d8-s5 — Install, update and recover the daemon inside WSL

**User value:** `size: L`

A Windows user can install and maintain the daemon in the intended WSL environment and retain repositories and configuration after interruption or failed update.

**Depends on:** `s1`, `s2`, `s3`, `s4`

**Extends:** [[c7]] [[c9]] [[c15]]

**Acceptance criteria:**

- **ac1:** Given A supported Windows host with WSL installed and available and an isolated supported distribution/user profile, when the user installs, starts, checks, stops and restarts the daemon through supported entry points, then the exact authenticated Linux runtime/artifact serves the backend inside WSL and concurrent controls address the same installation without requiring an ambient Windows daemon runtime. _(operationalizes `k1`, `k2`, `k3`, `k7`)_
- **ac2:** Given A WSL daemon installation with repositories, stores and configuration in separate running and stopped cases, when the user updates or returns to an authenticated retained release, then the selected verified release runs inside the intended WSL context, data remains intact and the prior running/stopped intent is preserved. _(operationalizes `k5`, `k7`)_
- **ac3:** Given Installation or update interrupted at durable transitions, concurrent commands, or a distribution that stops and restarts, when the user retries or recovers the operation, then recovery reaches verified consistent state or keeps its guard and evidence, and cannot select another distribution/user or discard unresolved ownership and data. _(operationalizes `k3`, `k7`, `k9`)_
- **ac4:** Given A corrupt, changed, wrong-target or incorrectly authorized artifact and a healthy prior installation, when installation or update is attempted, then the artifact cannot activate and the prior verified release and data stay available; isolated qualification authority cannot authorize public production activation. _(operationalizes `k2`, `k7`, `k9`)_
- **ac5:** Given An installation sharing its Windows host and WSL environment with unrelated work, when the user uninstalls insrc, then only owned application work and installation content are retired, user data is retained by default, and other distributions, users and unrelated processes are not shut down or removed. _(operationalizes `k3`, `k7`)_
- **ac6:** Given Existing Linux and macOS installers and release lanes, when shared delivery paths are reused for WSL, then their activation, rollback, state and trust contracts retain their relevant regressions, and target-specific qualification remains distinct. _(operationalizes `k7`, `k10`)_

### 6.6 STORY-b96c401021db48d8-s6 — Use the WSL daemon from the terminal, MCP and VS Code

**User value:** `size: L`

A Windows developer can use the same WSL daemon from the terminal, coding assistants and VS Code, including after reconnect or update.

**Depends on:** `s3`, `s4`, `s5`

**Extends:** [[c10]] [[c15]]

**Acceptance criteria:**

- **ac1:** Given Supported terminal/MCP entry points and the current VS Code extension with the selected WSL environment, when the user installs or discovers the daemon, registers a WSL repository and uses indexing, queries, status and workflow/approval interaction, then all clients reach the same verified WSL installation, resolve its repository paths consistently and access stores only through daemon IPC. _(operationalizes `k2`, `k5`, `k6`, `k8`)_
- **ac2:** Given Active terminal, MCP and VS Code sessions during cancellation, daemon update or loss of WSL availability, when the connection closes and later reconnects, then the actual outcome is visible, launchers follow the selected verified release/context and clients cannot spawn a conflicting store owner or reuse stale peer authority. _(operationalizes `k3`, `k4`, `k7`, `k8`, `k9`)_
- **ac3:** Given Existing Linux and macOS client packages, when Windows-to-WSL dispatch and assets are introduced, then their runtime, installation/control and communication paths retain their required compatibility checks. _(operationalizes `k8`, `k10`)_

### 6.7 STORY-b96c401021db48d8-s7 — Use the WSL daemon from JetBrains

**User value:** `size: L`

A Windows JetBrains developer can reach and control the same WSL daemon and use its daemon-backed features for repositories in that environment.

**Depends on:** `s3`, `s4`, `s5`

**Extends:** [[c8]] [[c15]]

**Acceptance criteria:**

- **ac1:** Given The current JetBrains plugin in an isolated Windows IDE profile and a supported WSL daemon installation, when the user selects the environment, installs or discovers the daemon and uses lifecycle, indexing, query and workflow/approval features for a WSL repository, then the plugin selects the same verified installation, maps repository identity consistently and accesses stores exclusively through supported daemon communication. _(operationalizes `k2`, `k5`, `k6`, `k8`)_
- **ac2:** Given Active JetBrains requests or subscriptions during cancellation, daemon update, or WSL interruption, when the IDE observes failure and reconnects, then the current result/error/stream semantics and actual outcome are preserved without choosing a different WSL context, inheriting an exited peer authority or launching a second store owner. _(operationalizes `k3`, `k4`, `k5`, `k8`, `k9`)_
- **ac3:** Given Existing Linux and macOS JetBrains installation and communication, when Windows/WSL support and packaged assets are added, then their required compatibility suites pass and the daemon contract remains aligned across clients. _(operationalizes `k5`, `k8`, `k10`)_

### 6.8 STORY-b96c401021db48d8-s8 — Qualify Windows delivery in WSL and reconcile the cleanup handoff

**User value:** `size: L`

Users receive a verifiable Windows/WSL deployment with evidence for its actual execution and storage environment, and the cleanup owner receives an explicit, compatible prerequisite handoff.

**Depends on:** `s1`, `s2`, `s3`, `s4`, `s5`, `s6`, `s7`

**Acceptance criteria:**

- **ac1:** Given The exact candidate and declared Windows host, WSL mode/version, Linux kernel/distribution/user and filesystem baseline, when qualification runs installation, runtime/native loads, lifecycle, hostile-peer, repository/persistence, provider, analysis/workflow, update/recovery and both IDE client scenarios on the Windows VM through WSL, then required cases pass with matching source/artifact/runtime/environment fingerprints, logs and confirmed cleanup; daemon stores and simulation/pressure/interruption fixtures use the WSL Linux filesystem, and bare Linux or direct Windows filesystem runs cannot substitute. _(operationalizes `k1`, `k2`, `k3`, `k4`, `k5`, `k6`, `k7`, `k8`, `k9`, `k11`)_
- **ac2:** Given The Windows/WSL candidate and existing qualified Linux/macOS targets, when final compatibility and trust-isolation checks run, then existing supported behavior remains validated and each support claim is limited to the actually qualified deployment and artifact. _(operationalizes `k9`, `k10`)_
- **ac3:** Given A completed WSL delivery and the existing approved cleanup task whose text requires native Windows lifecycle and NTFS qualification, when the dependent task owner prepares admission, then the handoff records exact commits and lifecycle/IPC/packaging evidence and routes the incompatible cleanup requirements through governed revision and human approval; WSL filesystem evidence is not accepted as NTFS qualification and unqualified deletion remains disabled. _(operationalizes `k12`)_

## 7. References

- **[[c1]]** `stakeholder` `User instruction: yes, start the full windows build; earlier Windows VM/components availability.` — "yes, start the full windows build"
- **[[c2]]** `step-output` `s1`
- **[[c3]]** `code` `build-process-broker.mjs:18`
- **[[c4]]** `doc` `docs/standalone/close-managed-temp-cleanup-containment-progress-E20261203ed2fcb00/S001/PLAN.md:94` — "Begin only when native Windows daemon lifecycle, IPC and packaging support is delivered."
- **[[c5]]** `doc` `docs/standalone/use-daemon-owned-node-runtime-predictable-E20261120175ab0d1/S001/LLD.md:72` — "unknown targets including Windows fail explicitly rather than select system Node"
- **[[c6]]** `convention` `AGENTS.md`
- **[[c7]]** `doc` `docs/standalone/enable-managed-daemon-lifecycle-macos-install-E202611115d5478c6/S001/LLD.md`
- **[[c8]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/lifecycle/DefaultPrivateNodeProvisioner.kt:21` — "Windows source runtime is not qualified; no system Node fallback"
- **[[c9]]** `doc` `docs/epics/ship-signed-linux-x86-64-daemon-E2026111656343cf2/DEF.md:64` — "Linux x86-64 only for new signed artifacts. Preserve Linux ARM source checkout and code sync."
- **[[c10]]** `code` `vscode-plugin/src/daemon/paths.ts`
- **[[c11]]** `code` `src/daemon/managed-temp-peer.ts:22`
- **[[c12]]** `step-output` `s1`
- **[[c13]]** `step-output` `s2`
- **[[c14]]** `step-output` `s3`
- **[[c15]]** `stakeholder` `.insrc/artifacts/DEF-b96c401021db48d8.feedback.jsonl` — "Windows implementation relies on WSL being installed and available. The daemon runs within the WSL environment, hence the simulation should use WSL not direct windows filesystem."
- **[[c16]]** `code` `src/shared/ipc-client.ts`
