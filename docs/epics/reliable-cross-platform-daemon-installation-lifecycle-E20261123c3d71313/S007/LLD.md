<!-- insrc:artifact LLD-c3d71313f34bce71-s7 -->

# LLD: STORY-c3d71313f34bce71-s7 — Manage daemon installation and lifecycle in JetBrains

## Summary

**Epic:** `reliable-cross-platform-daemon-installation-lifecycle`
**HLD base run:** `wf-1795612799378-x1xqpi`
**HLD effective hash:** `ca69fcdcd2b0...`
**Tracker:** [insors-ai/insrc#249](https://github.com/insors-ai/insrc/issues/249)

JetBrains will check the selected Insrc daemon at startup and offer an exact upgrade for the selected bundle or dev delivery. Installation and upgrades use the shared installer in a native terminal, with the installed TUI opening in that terminal when the owner records readiness. This story covers macOS and Linux and uses the same owner-provided status, retry and shutdown evidence as the VS Code adapter.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Diagrams](#5-diagrams)
6. [Interaction with shared contracts](#6-interaction-with-shared-contracts)
7. [Error paths](#7-error-paths)
8. [Test strategy](#8-test-strategy)
9. [Alternatives considered](#9-alternatives-considered)
10. [References](#10-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`, `s3`, `s4`, `s5`, `s6`

S1 owns release, runtime, lock and payload verification. S7 must use the selected control and package the canonical installer without bundling Node or building a second control plane. S2 owns dev provenance and exact source selection. Present both bundle and dev offers using the owner-provided offer ID, leaving delivery resolution to the manager. S3 owns Ollama consent and first-install cleanup, with dependency choices inside the terminal, no agent CLI auto-install, and positive owner evidence for a new post-cleanup operation. S4 owns application readiness, daemon exit evidence and IPC shutdown. The approved standalone prerequisite supplies optional exact live-drain proof. S4 T12 is open and immediate native stop is evidenced on macOS ARM64. Linux graceful evidence is focused and broader VM qualification remains open. S5 owns hooks, retained candidate and migration recovery. Use owner diagnostics and the eligible same-operation retry, and leave hook execution to the manager. S6 establishes canonical POSIX discovery, exact terminal offer handoff, verified asset/MCP selection and host fixtures. S6 is approved with override, with review findings still open. JetBrains must keep observation disposal separate from an admitted manager, distinguish an idle retained shell from an active terminal job, and allow recovery after transient upgrade discovery. The VS Code fixture used adjusted observation timings, so S7 should exercise the shipped timing path. S2 and S3 are complete with workflow overrides and passing recorded tests. Windows implementation and platform release qualification remain deferred. The S7 impact review found four integration details. Existing install intent correlation is scoped to first install. An upgrade joins the owner result by the exact launch operation ID and checks readiness on its accepted candidate release. Retry Install preflight can verify the interrupted operation, while the shared script takes only a fresh launch ID and independently re-inspects and confirms the currently eligible cleanup. The main JetBrains gateway, persistent Connections lanes, Debug status, onboarding and MCP registration have distinct call sites that must consume one verified installation. JetBrains asset staging currently omits release.json and does not track the qualified source directory and target as Gradle inputs. A default-home daemon alongside a managed installation in a different home and consecutive target changes are necessary regression cases.

**Sources:**
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S001/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S002/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S003/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t12.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/evidence/t6-vscode-host.md
- docs/standalone/expose-immediate-shutdown-eligibility-exact-live-E20261202a4fd2ab6/S001/BUILD.md
- vscode-plugin/src/installer-terminal.ts
- vscode-plugin/src/installer-control.ts
- src/installer/manager-observation.ts:84
- src/installer/discovery-entry.ts:115
- src/installer/manager.ts:191
- vscode-plugin/src/installer-terminal.ts:264
- src/installer/terminal-main.ts:73
- src/installer/terminal-install.ts:63
- src/installer/manager.ts:631
- vscode-plugin/src/installer-terminal.ts:85
- jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGatewayService.kt:16
- jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/connections/ConnectionsSessionService.kt:115
- jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/debug/DebugStatusCardReader.kt:37
- jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/host/McpWiringLifecycle.kt:22
- jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/host/InsrcMcpRegistration.kt:77
- vscode-plugin/src/activation.ts:197
- scripts/sync-client-runtime-assets.mjs:9
- jetbrains-plugin/build.gradle.kts:130
- vscode-plugin/src/installer-assets.ts:49
- vscode-plugin/scripts/installer-package.ts:79

## 2. HLD context

> See **HLD-c3d71313f34bce71** § 2. Framework summary

**Rollout phase:** E — IDE parity
**Consumes:** `sc1` (Installation and release identity), `sc2` (Manager command and operation state), `sc3` (Dependency report and consent), `sc4` (Daemon shutdown and readiness), `sc5` (Ordered upgrade hook delegation), `sc6` (Local transport and explicit installation home), `sc7` (Shared terminal installer launch)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Own the foundational manifest, controller/operation/consent/hook/transport contracts because every branch already depends on s1. Private implementation covers bootstrap, runtime/payload integrity, bundle preparation/publication, platform lock adapter and atomic install records. Later stories implement lifecycle, checks and hooks behind these contracts. The canonical scripts and interactive installer mode are shared with manual invocation and both IDEs; terminal prompts and durable results are part of this foundation. Include the selected release's installed TUI entry/assets in the payload and default successful interactive installer-to-TUI handoff. The s1 LLD must explicitly reserve ManagerAction.install to the shared terminal bootstrap script and forbid IDE-adapter invocation. DEF traceability: E20261123c3d71313:S001:FR001 and this story's DEF acceptance criteria apply unchanged. Resolve manifest runtime identity through the private live-downloaded runtime store; remove publisher duplication of tools/node and runtime archives, update probes/launchers/inventory validation and preserve digest/target checks. — owns `sc1`, `sc2`, `sc3`, `sc5`, `sc6`, `sc7`
- `s2`: Private dev checkout/branch sync, lockfile installation and native build preparation; returns the same immutable prepared candidate. It does not define a second lifecycle or migration engine. Include the selected release's installed TUI entry/assets in the payload and default successful interactive installer-to-TUI handoff. DEF traceability: E20261123c3d71313:S002:FR001 and this story's DEF acceptance criteria apply unchanged. Build with the identity-bound separately installed Node/npm; omit runtime archives/distributions from prepared dev payloads and share s1 runtime resolution.
- `s3`: Private platform dependency detection, user-level Ollama installation and agent CLI recommendations. It implements foundational reports/consent and never auto-installs agent CLIs. DEF traceability: E20261123c3d71313:S003:FR001 and this story's DEF acceptance criteria apply unchanged. Download the official pinned Ollama asset live only after consent; do not package Ollama or models. Preserve independent Node foundation ownership and disclose downloaded versus installed size.
- `s4`: Private daemon start/readiness, boot guard integration, shutdown drain/immediate exit and exit-completion launcher wrapper; transport is shared. No delivery sync/build on start and no signal/PID daemon control. DEF traceability: E20261123c3d71313:S004:FR001 and this story's DEF acceptance criteria apply unchanged. — owns `sc4`
- `s5`: Private ordered migration runner, daemon migration-only mode, blocked-state persistence, interrupted-run validation and explicit retry. Hooks alone choose data changes and recovery policy. DEF traceability: E20261123c3d71313:S005:FR001 and this story's DEF acceptance criteria apply unchanged.
- `s6`: Private VS Code native terminal open/focus/launch integration, duplicate-action handling and post-install reconnect. It invokes the shared script and leaves all install prompts/output in that terminal, including after failure. Existing ordinary lifecycle and upgrade-consent UI remains thin. Successful installation automatically enters the installed TUI in that same terminal; the IDE only reconnects/status-checks and does not require a second click. DEF traceability: E20261123c3d71313:S006:FR001 and this story's DEF acceptance criteria apply unchanged.
- `s8`: Private isolated VM/runner fixtures, target matrix evidence and release qualification results, including real Windows named-pipe behavior and preservation of host v2 daemon. Terminal-install parity checks cover each IDE and manual invocation, paths with spaces/Unicode, missing terminal support, declined Ollama, Ctrl+C/close, duplicate windows, retained output and readiness-confirmed completion. Verify successful install enters TUI in the original terminal, install lock is released before TUI use, TUI exit leaves daemon running, and failure/cancellation never opens TUI. DEF traceability: E20261123c3d71313:S008:FR001 and this story's DEF acceptance criteria apply unchanged. Verify fresh live dependency acquisition and verified runtime reuse in both modes, application/IDE archives excluding Node/Ollama, decline/offline/digest failure behavior and resolved-runtime launch on each enabled target.

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `InstallationInspection`

```typescript
install.sh --inspect --home <home> --installation-id <id> [--operation-id <launchId>] → InstallationInspection
```

**Parameters:**
- `location: InstallationLocation` — Names one canonical local installation and endpoint.
- `launchId: String` _(optional)_ — Requests owner correlation for an existing terminal invocation.

**Returns:** `InstallationInspection` — One bounded snapshot from the packaged POSIX inspector.

**Errors:**
- `inspection-uncertain` when Selection or current operation cannot be established.
- `inspection-unsupported` when Installed control or the target lacks the required inspection contract.

**Preconditions:**
- Verify the publisher-provided target asset; inspect off the EDT under a deadline.

**Postconditions:**
- Validate protocol, exact installation and target, current selected release, canonical endpoint, executable containment and linkage between operation, retry and eligibility.
- Publish the verified installation, release, daemon instance and Unix endpoint as a single application binding for the gateway, Connections, Debug, onboarding and managed MCP registration. The verified Node and optional MCP entry come from the same selected release. Use the ordinary legacy binding only for the explicit legacy compatibility path.
- For a first install, including the new install after cleanup, require launch.match = last for the exact launch ID and matching selected readiness before reporting success. The inspection launch match is specific to first-install intent. For upgrades, match last.operationId to the terminal launch ID, require last.phase = ready with no error, and require selected and daemon readiness on the exact accepted candidate release.

### 3.2 `TerminalInstallLaunch`

```typescript
TerminalInstallLaunch → TerminalInstallHandle
```

**Parameters:**
- `launch: TerminalInstallLaunch` — Names one explicit script invocation and optional exact upgrade offer.

**Returns:** `TerminalInstallHandle` — Identity of the dedicated optional Terminal widget and its invocation.

**Errors:**
- `terminal-unavailable` when Missing Terminal plugin or unusable shell, host or widget.
- `offer-stale` when The selected current release or exact accepted offer changed.

**Preconditions:**
- A recognized target script and literal POSIX arguments are verified. Terminal APIs run on EDT. The user explicitly accepts an upgrade offer.

**Postconditions:**
- Launch the canonical script with the verified home, installation ID and a fresh operation ID. Upgrade adds --expected-offer-id. For Retry Install, compare the previously displayed cleanup operation with a fresh inspect response before opening the terminal. Pass only the new launch ID for the new install. The script independently discovers and explicitly confirms its currently eligible first-install cleanup, then attempts the fresh install. The IDE check supplies no cleanup authorization. Upgrade recovery goes through retry-migration for the same blocked operation.
- The script owns dependency prompts, install and the same-terminal TUI. Observe terminal command lifetime separately from owner readiness.

### 3.3 `UpgradeOffer`

```typescript
ManagerRequest(action = "check-upgrade") → ManagerEvent(result, state.message = JSON { offer: UpgradeOffer | null })
```

**Parameters:**
- `selected: Verified selected release` — Binds the current installation, release and delivery.

**Returns:** `UpgradeOffer?` — Decode the offer or null from the matching result event's state.message. Validate the offer against the verified installation, selected current release and delivery. A valid null means the selected delivery is current.

**Errors:**
- `offer-unavailable` when The verified lookup fails, times out, or returns mismatched evidence.

**Preconditions:**
- The observation is ready or stopped with a verified selection. During startup delay the check until any admitted autostart has settled.

**Postconditions:**
- One in-flight check per installation. A transient failure leaves the check retryable on later eligible observation with bounded backoff and visible diagnostics. A completed lookup and dismissal are recorded separately from failure.
- Recheck selection before opening the terminal. The canonical script and installed owner revalidate the same accepted offer before dependency decisions or cutover.

### 3.4 `ManagerRequest`

```typescript
ManagerRequest → ManagerEvent[]
```

**Parameters:**
- `request: ManagerRequest` — Uses the verified installed manager for check-upgrade, start, stop, restart or eligible retry-migration.
- `expectedDrain: ImmediateStopEligibility` _(optional)_ — JetBrains-local proof for fresh comparison before dispatching an explicit override. Forward stop with shutdownMode = immediate and the existing operationId in the installed ManagerRequest shape.

**Returns:** `ManagerEvent[]` — Manager progress, a terminal result for ordinary commands or a quiescing progress acknowledgment for immediate forwarding. Confirm completion with matching durable owner evidence and the required readiness or exit state.

**Errors:**
- `selection-changed` when Preflight selection, exact operation or live drain differs.
- `operation-unconfirmed` when Manager output or owner state cannot establish completion.

**Preconditions:**
- Use the verified installed Node and manager entry. Fresh ordinary lifecycle actions require a ready or stopped selection as appropriate. Retry Migration requires the exact owner-eligible blocked operation.
- Immediate override requires a current positive proof, separate confirmation, fresh proof comparison and original operation ID. Capability absence leaves graceful progress available.

**Postconditions:**
- Send one validated NDJSON request and close its input. Keep admitted manager output connected to bounded private diagnostics independent of project and IDE observation lifetimes. Reopen re-inspects the shared owner without replay.
- Checking current control eligibility, submitting an action and binding durable evidence are separate. An acknowledgment remains progress until exit or readiness is established.

## 4. Data model changes

### 4.1 `JetBrains selection and observation` — new

An application-scoped coordinator has zero or one current verified selection and per-identity observation state. Multiple project windows observe it. Project disposal removes its observers, while the installed manager owns mutations and their durable records. Ordinary Unix gateway scope follows the selected endpoint. Use a managed inspection deadline separate from coarse reachability and measure the shipped polling behavior. While graceful work is active, promptly inspect for valid immediate-stop proof. Route one-shot gateway calls, new Connections lanes, Debug identity, onboarding and managed MCP configuration from this binding. On a change of instance or endpoint, invalidate previous Connections authority and close its persistent lanes before accepting work on the replacement. Discard results from older bindings. Debug uses the selected identity and omits unavailable owner details. MCP keeps per-project working-directory scoping and writes the verified Node and MCP entry with the explicit installation home and ID. A managed selection with no verified MCP entry leaves managed wiring unavailable. The legacy project-open writer must not overwrite managed registration.

**Call sites:**
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGatewayService.kt`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/UnixSocketDaemonRpc.kt`
- `src/installer/discovery-entry.ts`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGatewayService.kt:16`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/connections/ConnectionsSessionService.kt:115`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/debug/DebugStatusCardReader.kt:37`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/host/McpWiringLifecycle.kt:22`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/host/InsrcMcpRegistration.kt:77`
- `vscode-plugin/src/activation.ts:197`

### 4.2 `JetBrains project terminal binding` — new

Each project has zero or one foreground invocation binding per selected installation. The widget association is by object identity. A project may retain any previously used shell after the TUI exits. Use the optional bundled Terminal plugin and its pinned 2024.2 TerminalToolWindowManager, TerminalTabState and TerminalWidget APIs. Supply an explicit POSIX shell and capture the exact widget on the EDT. Use a command-scoped termination signal from a supported SDK or a private per-invocation completion marker from a minimal POSIX wrapper around the sole canonical script call. That signal governs focus and releases the foreground binding without closing the tab. It conveys no installation result. Never use shell text or tab lifetime to infer foreground completion. If the signal is unavailable and admission is uncertain, show that state, allow focusing the retained widget separately, and allow an explicit fresh launch only when a new owner check allows that action. Never replay a command.

**Call sites:**
- `src/installer/manager-observation.ts`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/platform/InsrcProjectOpenActivity.kt`
- `vscode-plugin/src/installer-terminal.ts`

### 4.3 `Installed operation and IDE observation lifetime` — invariant-change

An IDE request names one owner operation and multiple windows may observe it. On POSIX, dispatch mutations using the verified Node and manager directly. Redirect manager stdout and stderr to private per-invocation files so project/plugin/IDE observer disposal cannot terminate the manager or close a pipe it depends on. Bound read, display and retained closed diagnostics. Release or prune only positively retired records. Timeout or display disposal ends the observer and leaves admitted installer work with the installed owner. Reload uses inspection of the existing operation, including an immediate proof when available. No editor-side lifecycle lock, PID lookup, daemon signal, or new wire interface.

**Call sites:**
- `src/installer/manager-entry.ts`
- `src/installer/manager-observation.ts`
- `src/installer/operation-control.ts`
- `vscode-plugin/src/installer-control.ts`

### 4.4 `JetBrains POSIX installer resources` — new

Stage the qualified install.sh, installer-assets.json and release.json as one exact target resource set. Bind the declared target OS and architecture, release and source identities, script byte count and digest, and the script's control digests to the descriptor. Gate the exact offer action on the verified script capability. Declare the source directory contents and target as Gradle inputs. Remove superseded generated and processed installer resources when inputs change, including when qualified inputs are removed. Check the staged set and verify the same three entries and bytes in the final ZIP's plugin JAR. A development package without verified inputs retains ordinary gateway functions and surfaces managed actions as unavailable. Keep the optional Terminal descriptor isolated and verify with the current SDK baseline.

**Call sites:**
- `jetbrains-plugin/build.gradle.kts:143`
- `scripts/sync-client-runtime-assets.mjs`
- `vscode-plugin/scripts/installer-package.ts`
- `scripts/sync-client-runtime-assets.mjs:9`
- `jetbrains-plugin/build.gradle.kts:130`
- `vscode-plugin/src/installer-assets.ts:49`
- `vscode-plugin/scripts/installer-package.ts:79`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)
- [Component dependencies](./component-dependency.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc1` | consumes | The verified inspector chooses the installation, release, runtime and executable paths. The packaged application excludes the installed private runtime. |
| `sc2` | consumes | Issue verified manager actions and retain exact operation IDs, with start/stop/restart and explicit retries based on current owner evidence. Terminal bootstrap owns install/upgrade mutation. |
| `sc3` | consumes | The script presents Ollama consent and agent recommendations in the native terminal. |
| `sc4` | consumes | Read current owner readiness and exact optional immediate-stop proof. Forward an explicit confirmed override on the original operation; lack of proof leaves graceful progress. |
| `sc5` | consumes | Display owner hook ID, version and stage and pass the exact eligible migration retry. The manager selects the candidate and owns recovery. |
| `sc6` | consumes | Use the exact verified Unix endpoint for one-shot RPC and persistent Connections lanes. Debug, onboarding and managed MCP registration consume the same binding. Windows bridge work remains deferred. |
| `sc7` | consumes | The Terminal adapter launches the same canonical script and preserves the original session. First install uses owner launch correlation. Upgrade uses the operation ID and readiness of the accepted candidate. The wrapper completion marker governs the foreground binding only. |

## 7. Error paths

**Error cases**

- **Missing, corrupt or unsupported installation or resource** (recoverable)
  - Detection: Canonical inspection distinguishes missing, unmanaged, unsupported, conflict and uncertainty. Package staging/runtime verification detects missing or mismatched manifest or bytes.
  - Response: A verified missing home can offer Install. An uncertain selection withholds installer mutations and displays the owner diagnostic. Preserve existing ordinary IPC for explicitly unmanaged or unsupported installations.
  - User impact: The user can distinguish setup from an unavailable or unsafe installation.
- **Upgrade lookup or offer becomes invalid** (recoverable)
  - Detection: Check-upgrade errors, expires, or reports a different installation, delivery or release. The terminal separately resolves the exact expected offer before consent or disruption.
  - Response: Report failure and allow a later eligible observation to retry with bounded backoff. A new offer needs its own explicit consent.
  - User impact: A failed lookup stays visible and recoverable. A different candidate never inherits consent.
- **Terminal creation or command lifetime is uncertain** (recoverable)
  - Detection: The optional plugin, supported shell or exact widget is unavailable, or a command-scoped completion signal is missing.
  - Response: Provide a safe manual command when the selected script and arguments can still be verified. Stop observing a disposed widget, read durable state again, and offer a fresh explicit action only after the owner allows it.
  - User impact: The user can preserve terminal output and recover without a duplicate command.
- **Editor closes, reloads or times out during an admitted manager action** (recoverable)
  - Detection: Project disposal, reload or the observation deadline ends the editor session before a matching durable result has been observed.
  - Response: Retire subscriptions and bounded reads. Keep the verified installed manager running with independent output. On reopen inspect the same operation and show current progress, completion or uncertainty. Do not replay it.
  - User impact: Stopping or restarting can finish after the project or editor closes.
- **Recovery identity or shutdown proof changed** (recoverable)
  - Detection: A fresh snapshot differs from the selected release, exact blocked operation or confirmed drain tuple, or the owner refuses the action.
  - Response: Show the owner refusal and refresh. Preserve graceful progress when immediate action was unavailable. Retain hook ID, version and phase from owner diagnostics.
  - User impact: A stale action cannot start another install or target a different daemon.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| The original TUI is active in the same terminal and a duplicate Install is requested | Focus the exact positively associated terminal and send no new command. |
| The script and TUI exit while their interactive shell stays open | Retain the shell and release the foreground binding. Upgrade and Retry Install follow fresh eligibility and open an appropriate terminal. |
| Two project windows open and one closes during a graceful drain | Reuse the application observer for surviving windows. Preserve owner lifetime and route any supported immediate action only after fresh exact confirmation. |
| The user dismisses a valid offer or an earlier lookup fails transiently | A dismissal does not open a terminal or repeatedly prompt for that offer within the activation. A failed lookup is retryable. |
| The original install cleans up and a fresh operation later reaches readiness | Verify the new launch ID through the first-install launch match and current readiness. A changed cleanup identity at IDE preflight requires a fresh action. When the script discovers a currently eligible cleanup, the terminal asks for consent for that specific operation. |
| The host has no native immediate-stop proof | Continue observing graceful work and display no immediate action. |
| The upgrade reports uncorrelated launch evidence while the accepted candidate is ready | Verify success only when the successful last result names this terminal launch and the selected and ready daemon identities match the accepted candidate. Report independent readiness without attributing it to this launch when either match fails. |
| The verified managed daemon changes while the host v2 daemon remains reachable | Rebind existing clients to the new verified instance and retire the previous Connections lanes. Keep legacy default details and configuration outside the managed binding. Discard stale asynchronous results. |
| A preceding Gradle build staged another target or qualified assets have been removed | A rebuild stages only the current qualified target's three matching artifacts, or removes all installer resources for the development build. Reject a final archive with stale, mixed or misbound installer bytes. |

**Invariants to preserve**

- The shared script owns terminal interaction and the installed TUI. Manager and IDE never open application stores directly. [[c1]]
- Current direct Unix application IPC remains compatible. Every managed daemon consumer uses the same verified installation, release, instance and endpoint, including Connections and MCP. [[c2]]
- One installed controller owns mutation. No IDE disposal kills an admitted manager, and no daemon PID or signal fallback is used. [[c3]]

## 8. Test strategy

**Test framework:** `JetBrains Kotlin tests through the repository Gradle IntelliJ Platform test runner, with a disposable editor-host POSIX fixture and the existing installer Node test coordinator for shared regressions.`

**Test levels**

- **unit** — Prove bounded observation, one startup upgrade lookup, and explicit terminal ownership policy.
  - Subjects: `startup-selects-autostarts-and-reconnects-one-verified-instance`, `startup-offer-transient-failure-retries-and-dismissal-opens-no-terminal`, `same-widget-duplicate-focus-and-idle-shell-allows-new-action`, `busy-corrupt-unmanaged-and-cross-window-mutation-admission`
  - Fixtures: `Injected snapshots, manager executor, monotonic observation clock, Terminal widget identity and IDE disposal callbacks.`
- **contract** — Consume the same checked schema, owner IDs and published assets as the shared installer.
  - Subjects: `mac-linux-qualified-zip-asset-parity-and-terminal-disabled-gateway`, `exact-bundle-dev-offers-stale-consent-refuses-before-terminal-changes`, `operation-retry-launch-correlation-and-drain-proof-shape`, `gradle-rebuild-replaces-verified-installer-resources-in-final-zip`, `upgrade-owner-result-matches-exact-launch-and-accepted-candidate`
  - Fixtures: `Canonical inspector and manager snapshots, published-format asset manifests and host target mismatch cases.`, `Build with qualified publisher-format assets, switch declared target and source without cleaning, then remove qualified input and rebuild. Check final ZIP/JAR entry parity for all three files. Reject missing descriptor, target or digest mismatch and leftover installer resources, including duplicate entries.`, `Use shipped state.message offer framing and real owner snapshots. Accept an upgrade whose install launch match is uncorrelated when the successful result and candidate readiness match. Refuse to claim success for another operation or another ready release.`
- **integration** — Validate foreground terminal behavior and installed-manager lifetime using disposable real processes.
  - Subjects: `native-terminal-shared-script-original-tui-then-idle-shell-retry-or-upgrade`, `project-close-and-ide-reload-during-start-stop-restart-reconciles-without-replay`, `owner-correlated-install-cleanup-and-exact-migration-retry`, `graceful-default-and-confirmed-exact-immediate-with-shipped-timings`, `alternate-home-rebinds-all-jetbrains-clients-and-retires-old-connections`, `retry-install-rechecks-cleanup-id-and-launches-with-fresh-id`
  - Fixtures: `Disposable JetBrains host and isolated verified owner. Real terminal with spaces/Unicode/quotes, capability present/absent fixtures, both deliveries, live daemon exit and release evidence. Exercise packaged action wiring with production observation timing.`, `Two isolated daemon endpoints, with the default endpoint simulating the still-running legacy v2 daemon. Exercise gateway, Connections, Debug, onboarding and MCP after a managed daemon instance or endpoint change. Cover unknown MCP entry, stale in-flight results and the unchanged legacy binding.`, `Change the cleanup operation before IDE preflight and verify terminal launch is withheld. For an eligible retry, inspect the actual script arguments and confirm the terminal independently prompts for its current cleanup, runs a new install with the fresh ID, and distinguishes exact same-operation Upgrade Retry.`
- **smoke** — Verify package loading and shared installer regressions.
  - Subjects: `scoped-jetbrains-and-installed-owner-host-regressions-with-cleanup`
  - Fixtures: `Configured JetBrains IDE families for verifier and disposable macOS/Linux owner fixtures. Full VM and release matrix belongs to S8.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `startup-selects-autostarts-and-reconnects-one-verified-instance`, `busy-corrupt-unmanaged-and-cross-window-mutation-admission`, `mac-linux-qualified-zip-asset-parity-and-terminal-disabled-gateway`, `alternate-home-rebinds-all-jetbrains-clients-and-retires-old-connections`, `gradle-rebuild-replaces-verified-installer-resources-in-final-zip` |
| `ac2` | `startup-offer-transient-failure-retries-and-dismissal-opens-no-terminal`, `exact-bundle-dev-offers-stale-consent-refuses-before-terminal-changes`, `native-terminal-shared-script-original-tui-then-idle-shell-retry-or-upgrade`, `upgrade-owner-result-matches-exact-launch-and-accepted-candidate` |
| `ac3` | `same-widget-duplicate-focus-and-idle-shell-allows-new-action`, `operation-retry-launch-correlation-and-drain-proof-shape`, `project-close-and-ide-reload-during-start-stop-restart-reconciles-without-replay`, `owner-correlated-install-cleanup-and-exact-migration-retry`, `graceful-default-and-confirmed-exact-immediate-with-shipped-timings`, `scoped-jetbrains-and-installed-owner-host-regressions-with-cleanup`, `retry-install-rechecks-cleanup-id-and-launches-with-fresh-id` |

## 9. Alternatives considered

### 9.1 a1: Application-scoped installer coordination — **CHOSEN**

Share one observation stream and accepted-offer state across windows, with project terminals and durable installed manager operations.

Use existing JetBrains app scope for the single selected installation and off-EDT observation, existing Unix application transport, and an optional native Terminal adapter. Consume the published POSIX asset and selected manager. Keep terminal presentation and durable mutation lifetime independent of any project.

### 9.2 a2: Independent project-scoped installer coordination

Give each project an observation loop and terminal binding while the installed manager serializes mutations.

Drive the same canonical POSIX inspection and verified manager from each project service. Each project resolves terminal state and upgrade identity using its own observers, while the installed controller alone admits mutations.

**Rejected because:** Per-project terminal ownership works, but per-project daemon selection repeats inspection and needs cross-window coordination for app-scoped services.

## 10. References

- **[[c1]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/HLD.md`
- **[[c2]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/UnixSocketDaemonRpc.kt`
- **[[c3]]** `code` `src/installer/manager.ts`
- **[[c4]]** `code` `src/installer/discovery-entry.ts`
- **[[c5]]** `code` `src/installer/manager-observation.ts`
- **[[c6]]** `code` `src/installer/operation-control.ts`
- **[[c7]]** `code` `src/installer/manager-entry.ts`
- **[[c8]]** `code` `src/installer/terminal-install.ts`
- **[[c9]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGatewayService.kt`
- **[[c10]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/platform/InsrcProjectOpenActivity.kt`
- **[[c11]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/ops/DaemonConfigurable.kt`
- **[[c12]]** `code` `jetbrains-plugin/build.gradle.kts`
- **[[c13]]** `code` `scripts/sync-client-runtime-assets.mjs`
- **[[c14]]** `code` `vscode-plugin/scripts/installer-package.ts`
- **[[c15]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/BUILD.md`
- **[[c16]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/evidence/t6-vscode-host.md`
- **[[c17]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t12.md`
- **[[c18]]** `prior-artifact` `docs/standalone/expose-immediate-shutdown-eligibility-exact-live-E20261202a4fd2ab6/S001/BUILD.md`
- **[[c19]]** `doc` `https://raw.githubusercontent.com/JetBrains/intellij-community/idea/242.23726.103/plugins/terminal/src/org/jetbrains/plugins/terminal/TerminalToolWindowManager.java`
- **[[c20]]** `doc` `https://raw.githubusercontent.com/JetBrains/intellij-community/idea/242.23726.103/plugins/terminal/src/org/jetbrains/plugins/terminal/TerminalTabState.java`
- **[[c21]]** `doc` `https://raw.githubusercontent.com/JetBrains/intellij-community/idea/242.23726.103/platform/execution-impl/src/com/intellij/terminal/ui/TerminalWidget.kt`
- **[[c22]]** `code` `vscode-plugin/src/installer-terminal.ts`
- **[[c23]]** `code` `vscode-plugin/src/installer-control.ts`
- **[[c24]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/DEF.md#67-story-c3d71313f34bce71-s7-manage-daemon-installation-and-lifecycle-in-jetbrains`
- **[[c25]]** `code` `src/installer/__tests__/canonical-installer-discovery.test.ts`
- **[[c26]]** `code` `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/Sc1ActivationIntegrationTest.kt`
- **[[c27]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/connections/ConnectionsSessionService.kt:115`
- **[[c28]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/debug/DebugStatusCardReader.kt:37`
- **[[c29]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/host/McpWiringLifecycle.kt:22`
- **[[c30]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/host/InsrcMcpRegistration.kt:77`
- **[[c31]]** `code` `vscode-plugin/src/activation.ts:197`
- **[[c32]]** `code` `vscode-plugin/src/installer-assets.ts:49`
- **[[c33]]** `code` `src/installer/terminal-main.ts:73`

## Citations

- **[[c1]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/HLD.md`
- **[[c2]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/UnixSocketDaemonRpc.kt`
- **[[c3]]** `code` `src/installer/manager.ts`
- **[[c4]]** `code` `src/installer/discovery-entry.ts`
- **[[c5]]** `code` `src/installer/manager-observation.ts`
- **[[c6]]** `code` `src/installer/operation-control.ts`
- **[[c7]]** `code` `src/installer/manager-entry.ts`
- **[[c8]]** `code` `src/installer/terminal-install.ts`
- **[[c9]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGatewayService.kt`
- **[[c10]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/platform/InsrcProjectOpenActivity.kt`
- **[[c11]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/ops/DaemonConfigurable.kt`
- **[[c12]]** `code` `jetbrains-plugin/build.gradle.kts`
- **[[c13]]** `code` `scripts/sync-client-runtime-assets.mjs`
- **[[c14]]** `code` `vscode-plugin/scripts/installer-package.ts`
- **[[c15]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/BUILD.md`
- **[[c16]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/evidence/t6-vscode-host.md`
- **[[c17]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t12.md`
- **[[c18]]** `prior-artifact` `docs/standalone/expose-immediate-shutdown-eligibility-exact-live-E20261202a4fd2ab6/S001/BUILD.md`
- **[[c19]]** `doc` `https://raw.githubusercontent.com/JetBrains/intellij-community/idea/242.23726.103/plugins/terminal/src/org/jetbrains/plugins/terminal/TerminalToolWindowManager.java`
- **[[c20]]** `doc` `https://raw.githubusercontent.com/JetBrains/intellij-community/idea/242.23726.103/plugins/terminal/src/org/jetbrains/plugins/terminal/TerminalTabState.java`
- **[[c21]]** `doc` `https://raw.githubusercontent.com/JetBrains/intellij-community/idea/242.23726.103/platform/execution-impl/src/com/intellij/terminal/ui/TerminalWidget.kt`
- **[[c22]]** `code` `vscode-plugin/src/installer-terminal.ts`
- **[[c23]]** `code` `vscode-plugin/src/installer-control.ts`
- **[[c24]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/DEF.md#67-story-c3d71313f34bce71-s7-manage-daemon-installation-and-lifecycle-in-jetbrains`
- **[[c25]]** `code` `src/installer/__tests__/canonical-installer-discovery.test.ts`
- **[[c26]]** `code` `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/Sc1ActivationIntegrationTest.kt`
- **[[c27]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/connections/ConnectionsSessionService.kt:115`
- **[[c28]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/debug/DebugStatusCardReader.kt:37`
- **[[c29]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/host/McpWiringLifecycle.kt:22`
- **[[c30]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/host/InsrcMcpRegistration.kt:77`
- **[[c31]]** `code` `vscode-plugin/src/activation.ts:197`
- **[[c32]]** `code` `vscode-plugin/src/installer-assets.ts:49`
- **[[c33]]** `code` `src/installer/terminal-main.ts:73`
