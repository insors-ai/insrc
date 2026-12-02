<!-- insrc:artifact LLD-c3d71313f34bce71-s6 -->

# LLD: STORY-c3d71313f34bce71-s6 — Manage daemon installation and lifecycle in VS Code

## Summary

**Epic:** `reliable-cross-platform-daemon-installation-lifecycle`
**HLD base run:** `wf-1795612799378-x1xqpi`
**HLD effective hash:** `ca69fcdcd2b0...`
**Tracker:** [insors-ai/insrc#248](https://github.com/insors-ai/insrc/issues/248)

VS Code starts and reconnects to a verified managed installation, and offers installation or an exact upgrade in a native terminal. The canonical installer owns prompts and starts the TUI in that terminal. The extension displays bounded lifecycle state and exposes explicit same-operation recovery when the shared manager offers it.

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

**Stories covered:** `s1`, `s2`, `s3`, `s4`, `s5`

- S1 ships a private Node runtime, immutable installed controls, and digest-pinned installer resources rendered for one target. The ordinary installed-manager launcher already needs the verified release/runtime pair, so the current LLD leaves cold discovery unspecified. The VS Code publish job currently supplies no qualified installer asset directory.
- S2 records the exact dev source receipt and uses the common installed control resolver. Bundle and dev offers name the currently selected delivery and exact candidate. Discovery and observation need to work for both receipt formats and preserve the accepted source identity.
- S3 gates dependency choices in the terminal. Interrupted first-install cleanup is separate from upgrade recovery and allocates a new operation ID after cleanup; the first launch ID cannot stand in for completed install identity. The current installer script does not carry an IDE-accepted offer into terminal offer resolution.
- S4 supplies owner-verified lifecycle observations and forwards explicit immediate shutdown to the live owner of the original draining operation. Ordinary daemon.status reports reachability without selected release or instance identity. Immediate shutdown is currently qualified only on macOS ARM64. S4 macOS T12 stays failed, Linux focused cases passed with wider coverage open, and Windows remains deferred.
- S5 has completed. The installed manager retries the exact durable upgrade operation/candidate and owns retained migration proof. S5 adds terminal diagnostics with hook version and stage, a verified installed-manager retry command, and durable recovery across dispatch interruption. Ordinary inspect currently projects limited controller data inside a message string and omits retry eligibility, hook detail and verified readiness.
- The current VS Code activation code supplies a bounded reachability probe and a single startup settlement. The extension uses default-home socket connections and a legacy MCP launcher path. The post-install/restart path must be checked against the verified selected installation and current release.

**Sources:**
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S001/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S002/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S003/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t12.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/TESTS.md
- src/installer/installed-receipt.ts:42
- src/installer/manager-entry.ts:25
- src/installer/manager.ts:170
- src/installer/terminal-install.ts:52
- src/installer/operation-control.ts:102
- src/installer/native.ts:17
- src/installer/installed-launcher.ts:33
- vscode-plugin/src/activation.ts:39
- vscode-plugin/src/extension.ts:131
- scripts/sync-client-runtime-assets.mjs:33
- .github/workflows/vscode-plugin.yml:49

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
- `s7`: Private JetBrains native terminal open/focus/launch integration with the same script, stdin/output and post-install readiness behavior as VS Code; no independent wizard or hidden install. Preserve background activation/control and Windows IPC bridge for ordinary daemon operations. Successful installation automatically enters the installed TUI in that same terminal; the IDE only reconnects/status-checks and does not require a second click. DEF traceability: E20261123c3d71313:S007:FR001 and this story's DEF acceptance criteria apply unchanged.
- `s8`: Private isolated VM/runner fixtures, target matrix evidence and release qualification results, including real Windows named-pipe behavior and preservation of host v2 daemon. Terminal-install parity checks cover each IDE and manual invocation, paths with spaces/Unicode, missing terminal support, declined Ollama, Ctrl+C/close, duplicate windows, retained output and readiness-confirmed completion. Verify successful install enters TUI in the original terminal, install lock is released before TUI use, TUI exit leaves daemon running, and failure/cancellation never opens TUI. DEF traceability: E20261123c3d71313:S008:FR001 and this story's DEF acceptance criteria apply unchanged. Verify fresh live dependency acquisition and verified runtime reuse in both modes, application/IDE archives excluding Node/Ollama, decline/offline/digest failure behavior and resolved-runtime launch on each enabled target.

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `InstallationLocation`

```typescript
interface InstallationLocation { home: string; installationId: string; daemonEndpoint: LocalEndpoint }
```

**Parameters:**
- `location: InstallationLocation` — Canonical installation and endpoint selected by the shared owner.

**Returns:** `InstallationLocation` — One canonical installation home, identity and resolved IPC endpoint.

**Errors:**
- `installation-uncertain` when Target, owner, selected release or endpoint cannot be verified.

**Preconditions:**
- Runtime, extension execution host, terminal host and endpoint refer to the same selected installation.

**Postconditions:**
- Resolve the location before manager launch. Bind ordinary application IPC and terminal arguments to that same location.

### 3.2 `TerminalInstallLaunch`

```typescript
interface TerminalInstallLaunch { operationId: string; installationId: string; home: string; platform: 'posix' | 'powershell'; scriptPath: string; scriptVersion: string; scriptSha256: string; arguments: string[]; terminalName: 'Insrc Installation'; onInstallSuccess: 'launch-tui' }
```

**Parameters:**
- `intent: 'install' | 'upgrade'` — Explicit user action from the native surface.
- `offer: UpgradeOffer` _(optional)_ — Exact manager offer accepted in the IDE for upgrade.

**Returns:** `TerminalInstallLaunch` — One native terminal launch description using verified manual release resources.

**Errors:**
- `terminal-launch-failed` when Native shell/terminal unavailable, context mismatch or resources missing or invalid.
- `offer-stale` when The expected offer differs or is no longer available.

**Preconditions:**
- Verify qualified target, script bytes, version, digest and same-host access before creating a terminal.
- Upgrade requires the exact accepted offer and a shared installer that supports the expected offer argument.

**Postconditions:**
- Pass home, installation ID and launch/operation ID as safely encoded literal arguments. For an upgrade, pass the accepted offer ID as an expectation for the shared terminal to revalidate before dependency handling or lifecycle mutation.
- The installer owns terminal confirmation, dependency consent and the success-to-TUI handoff.

### 3.3 `TerminalInstallHandle`

```typescript
interface TerminalInstallHandle { operationId: string; terminalSessionId: string; state: 'opened' | 'reused' | 'launch-failed' }
```

**Parameters:**
- `launch: TerminalInstallLaunch` — Approved local user launch intent bound to one installation.

**Returns:** `TerminalInstallHandle` — One extension-window UI handle to the original terminal.

**Errors:**
- `busy` when The shared owner reports an unresolved operation.

**Preconditions:**
- Reuse only a handle positively tied to the same installation and live terminal, including any session currently hosting the installed TUI.

**Postconditions:**
- Repeated same-window actions focus the existing terminal and never enqueue another command.
- Closing the terminal ends observation of that terminal. A reload may reattach a positively identified surviving handle and never replays a prior command.

### 3.4 `InstallationObservation`

```typescript
interface InstallationObservation { operationId: string; phase: Phase; daemonReady: boolean; errorCode?: string }
```

**Parameters:**
- `location: InstallationLocation` — Selected installation to observe.
- `operationId: string` _(optional)_ — Exact owner-resolved operation to track when observing a terminal or mutation.

**Returns:** `InstallationObservation` — Shared readiness projected for VS Code from a typed, bounded owner inspection.

**Errors:**
- `readiness-uncertain` when Owner inspection times out, selected identity changes, or process/operation evidence stays inconclusive.

**Preconditions:**
- Read typed selection, current and last operation, retry eligibility and exact managed readiness through the owner. Keep protected capability values and journals inside the owner.

**Postconditions:**
- Correlate ready install or upgrade with the exact completion, currently selected release, matching endpoint and ready instance. Keep ordinary daemon reachability distinct from managed readiness.
- Surface owner-reported operation and hook ID/version/stage details where available and expose Retry only for the owner-identified recoverable operation.

### 3.5 `UpgradeOffer`

```typescript
interface UpgradeOffer { offerId: string; installationId: string; currentReleaseId?: string; candidateReleaseId: string; delivery: Delivery }
```

**Parameters:**
- `location: InstallationLocation` — The resolved managed installation and selected delivery context.

**Returns:** `UpgradeOffer` — An exact owner-generated offer for the existing bundle or dev delivery configuration.

**Errors:**
- `offer-stale` when The original installation, selected release, delivery or candidate identity no longer matches.

**Preconditions:**
- Check asynchronously after initial startup settles and when explicitly requested. Suppress offers for busy, corrupt or unmanaged selections.

**Postconditions:**
- Dismiss leaves the installation unchanged. Upgrade opens the shared terminal with the accepted offer ID. Reject stale offers without silently substituting a new candidate. Only an explicit new check may prompt after staleness.

## 4. Data model changes

### 4.1 `Owner-provided cold discovery and control` — new

Before planning implementation, track a shared sc1/sc2/sc6 prerequisite for bounded, read-only discovery and typed inspection that can run with no daemon and no private Node on a fresh home. Reuse the shared controller inspector and verified installed control resolver for bundle/dev selection. The shared boundary owns validation, supplies a verified control launch descriptor only for eligible managed selections, and keeps native control and migration proof private.

Classify missing, installed/stopped, managed ready, busy/blocked, corrupt/uncertain and unmanaged or unsupported predecessor separately. A reachable legacy endpoint can keep ordinary client features available under its existing context, with managed start/stop/upgrade unavailable. Probe failure alone never selects a fresh install or proves exit.

Start with one selected home and installation ID per extension window. Selection owns zero or one active release and at most one unresolved operation. Resolve the verified private Node and manager entry before constructing an argv-only child, pass one bounded validated NDJSON request, and require an exact operation/installation result. Never probe or select executables from PATH or infer the chosen release from filenames. Backend owner work is a prerequisite, not part of S6.

**Call sites:**
- `src/installer/installed-receipt.ts:42`
- `src/installer/manager-entry.ts:25`
- `vscode-plugin/src/activation.ts:39`
- `vscode-plugin/src/extension.ts:104`

### 4.2 `Activation, readiness and reconnection` — new

Reuse activateExtension and its 3-second initial probe off the activation path. One initial settlement classifies managed state, initiates allowed autostart after an installed/stopped observation, or exposes explicit Install for a genuinely missing installation. Check for an upgrade on each eligible startup, including extension updates. Bound/cancel read-only probes, discard stale generations and schedule visible long-running manager states outside the startup deadline.

Use owner-verified selection and readiness for every later one-shot reconnection as well. Track the last ready identity as installation, release and daemon instance, with the selected endpoint. Deduplicate reconnect per ready identity and rebind configured ordinary IPC, settings and workflow polling, registration/onboarding and MCP resolution after a real transition. Use that selected endpoint for custom-timeout and streaming calls as well. Resolve managed MCP entry and private Node from the verified selected release. Keep extension-only probes and reconnect state in memory and dispose them on close or reload.

**Call sites:**
- `vscode-plugin/src/activation.ts:73`
- `vscode-plugin/src/extension.ts:131`
- `vscode-plugin/src/extension.ts:176`
- `vscode-plugin/src/extension.ts:239`
- `vscode-plugin/src/extension.ts:1083`
- `src/shared/ipc-client.ts:218`
- `vscode-plugin/src/onboarding/onboarding.ts:38`

### 4.3 `Exact upgrade handoff and native terminal binding` — new

The owner of sc7 must add a shared expected-offer handoff accepted by both canonical scripts and terminal bootstrap. Use an explicit expected offer argument bound to the installation and launch request. The terminal compares it with the freshly resolved offer before dependency handling or shutdown and reports stale or unavailable offers. Terminal confirmation and any Ollama consent still occur through the canonical interactive flow. Manual invocations without an expected offer continue selecting and confirming their own offer.

VS Code uses window.createTerminal with a confirmed local-to-installation shell, cwd and minimal non-secret environment, then terminal.show(false) and one safely quoted literal command. Keep the interactive shell after the command/TUI exits. For same-window duplicate Install or Upgrade, focus the retained terminal associated with that installation. Never identify a terminal by name alone or use shell text, execution events or exit codes as readiness evidence. Do not send keystrokes to answer prompts.

Two windows can open terminals before either reaches manager admission; the shared controller lock serializes mutations from that point and the losing window observes busy or the authoritative result. A closed terminal or an owner never admitted leaves an unconfirmed outcome. Do not promise global terminal uniqueness or add an extension-side installation lock, queue or replay.

**Call sites:**
- `src/installer/manager.ts:170`
- `src/installer/terminal-main.ts:70`
- `src/installer/terminal-install.ts:72`
- `vscode-plugin/src/extension.ts:104`

### 4.4 `Durable observation and exact recovery` — new

The owner exposes typed inspection of selected installation/release, controller revision, active and last operations, eligible recovery ID and exact ready instance. Treat ManagerEvent state as progress until matched with current owner observation. Use bounded, cancellable observation while work is active and read state again after terminal close, reconnect or extension reload.

Distinguish a terminal launch ID from the owner-issued fresh ID created after S3 install cleanup. Associate a replacement operation only through explicit owner projection; without proven correlation report selected readiness independently from that launch. Retry Install returns to the terminal cleanup flow. A blocked upgrade exposes its retained operation ID and hook diagnostics and sends explicit retry-migration to the verified installed manager. The IDE does not rederive the candidate, interpret journal proof or try a new upgrade as a recovery shortcut.

**Call sites:**
- `src/installer/manager.ts:179`
- `src/installer/terminal-install.ts:52`
- `src/installer/installed-launcher.ts:33`
- `src/installer/installed-launcher.ts:53`

### 4.5 `Qualified VSIX resources and host binding` — new

Stage the same qualified manual script and metadata bytes for the package's declared installer targets. The owner publishes a target-identifiable asset input. VS Code release CI must supply it and inspect final VSIX contents. Require version, target, publication label, digest and byte count at package and launch boundaries. A single-target asset must only be advertised for that exact OS and architecture. Development packages without release assets keep ordinary IPC but expose installation as unavailable.

Check the actual extension and terminal execution target plus access to the selected installation home before offering or dispatching managed actions. Treat mismatched or unproven remote/web contexts as unavailable. Use the macOS/Linux qualification boundary and preserve per-feature capability checks. Windows launcher/bridge behavior remains deferred and belongs to later native qualification.

**Call sites:**
- `scripts/sync-client-runtime-assets.mjs:28`
- `vscode-plugin/src/extension.ts:104`

### 4.6 `Immediate shutdown during an existing drain` — new

Graceful stop remains the ordinary stop command. Offer a separate confirmed immediate override only when the selected installed owner reports support and a matching live operation is already quiescing. Send action=stop and shutdownMode=immediate with its existing installation and operation IDs through the verified manager. Forward to the same owner across windows. Duplicate intent coalesces. Dead, stale, unsupported or uncertain owners produce a visible result without a new lock, operation or timer. Native immediate exit is currently macOS ARM64-only. Treat graceful acknowledgement as progress until exit and release are confirmed.

**Call sites:**
- `src/installer/operation-control.ts:102`
- `src/installer/native.ts:17`
- `vscode-plugin/src/extension.ts:104`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc1` | consumes | Use owner-selected immutable release, delivery, native target and independently verified private runtime. Require the same release provenance for bundle and dev. |
| `sc2` | consumes | Use the shared verified command launcher and typed read-only inspection prerequisite. Route explicit start, stop, restart and retry through the manager. Never generate machine install or an IDE dependency decision. |
| `sc3` | consumes | Keep dependency checks, Ollama offers and user consent in the terminal. CLI recommendations remain advisory. |
| `sc4` | consumes | Use exact owner-verified managed readiness/exit and selected-target immediate capability. Escalate only the original operation while its owner is live. |
| `sc5` | consumes | Display owner-supplied hook diagnostics and same-operation retry eligibility. Carry the exact blocked ID without interpreting retained migration proof. |
| `sc6` | consumes | Bind the same owner-resolved installation home, identity and endpoint to terminal, control and ordinary IPC calls. Require verified host parity. |
| `sc7` | consumes | Launch the canonical qualified script with literal arguments. The expected-offer handoff and launch-to-fresh-operation association are owner-side prerequisites shared with S7. Leave prompts and TUI in the original terminal. |

## 7. Error paths

**Error cases**

- **Discovery or startup cannot verify the selected installation** (recoverable)
  - Detection: Typed inspection returns corrupt, unsupported, conflict or times out, or the selected release/endpoint changes.
  - Response: Keep the editor responsive. Display the owner error. Suppress autostart and installation until a fresh read identifies the state.
  - User impact: The user sees whether to retry inspection, repair the installation, or keep using an existing unmanaged connection.
- **Accepted upgrade offer becomes stale** (recoverable)
  - Detection: The canonical terminal asks the owner for the current offer and compares its ID and selection with the expected offer.
  - Response: Report offer-stale before dependency choices or shutdown. Leave the selected release alone and require an explicit new check.
  - User impact: A different candidate never inherits the old acceptance.
- **Terminal or script cannot be launched** (recoverable)
  - Detection: A qualified asset or shell check fails, the hosts cannot be verified as the same target, or the terminal API rejects the launch.
  - Response: Show the specific problem and, when verified bytes exist for that context, the exact manual command. Leave optional shell-level diagnostics in the original terminal.
  - User impact: An unavailable installation action remains visible without a silent fallback.
- **Terminal closes or owner outcome remains uncertain** (recoverable)
  - Detection: VS Code reports terminal disposal and the next typed observation lacks a correlated ready completion.
  - Response: Reconcile durable state once. Report incomplete/uncertain when evidence is missing. Preserve any owner-reported failure and explicit retry.
  - User impact: Closing a shell or a TUI cannot be mistaken for installer success.
- **Migration blocked or retry identity changed** (recoverable)
  - Detection: The owner publishes blocked diagnostics or rejects a retry ID that no longer matches the active operation.
  - Response: Show hook/version/stage where available and owner-eligible exact retry. Re-read on conflict. Preserve the installed-manager decision and any retained proof.
  - User impact: A blocked upgrade cannot trigger a new offer or fresh install.
- **Immediate override is unavailable** (recoverable)
  - Detection: The qualifying capability is absent, or the live owner, phase or operation identity declines the request.
  - Response: Keep graceful progress visible and report the unavailable/uncertain result. Leave the original owner and timer responsible for convergence.
  - User impact: The operation never escalates on its own.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Two windows choose Install before either reaches manager admission | Both may make the terminal handoff. One manager owns the mutation and the competing attempt observes busy or the completed result. |
| The original terminal hosts the TUI and Install is selected again in the same window | Focus the positively bound original terminal without resending its command. |
| Explicit retry of a failed initial install creates a new operation ID | Only an owner-projected association links the terminal launch to the replacement ID. Keep current readiness information available independently. |
| No coding CLI or Ollama install is declined | The shared terminal owns user choices and recommendations. Report the resulting owner outcome. |
| VS Code reloads while restart, install or an upgrade is active | Reconcile the selected installation and existing operation through typed inspection. Reuse a known surviving window terminal when available. Never replay input. |
| A configured selected endpoint responds under a different release or unmanaged daemon | Keep the managed state uncertain or unmanaged and suppress mutation. Existing ordinary features can retain their unmanaged connection. |

**Invariants to preserve**

- Terminal owns installation and upgrade interaction and dependency consent. A verified successful interactive installer operation releases its lock before handing the terminal to the installed TUI. [[c2]]
- Only the existing lock owner writes lifecycle state. A graceful acknowledgement is progress and immediate override is explicit and bound to the original operation. [[c2]]
- Use the selected installation endpoint and preserve the host v2 daemon. Keep managed capability gating and the story acceptance criteria. [[c3]]

## 8. Test strategy

**Test framework:** `node:test with node:assert/strict through the canonical VS Code test coordinator. Exercise native terminal behavior in an extension host with disposable homes and scoped shared-control fixtures. Real target and VSIX qualification stays with S8.`

**Test levels**

- **contract** — Validate discovery, exact offer/identity and lifecycle adapter rules at every owner boundary.
  - Subjects: `startup-classifies-managed-legacy-missing-busy-and-corrupt`, `autostart-uses-verified-control-on-selected-endpoint`, `initial-settlement-and-one-reconnect-per-verified-ready-identity`, `startup-and-extension-update-prompt-exact-offer`, `dismiss-does-not-launch`, `terminal-revalidates-accepted-offer-before-dependencies-or-shutdown`, `migration-diagnostics-and-exact-owner-eligible-retry`, `graceful-stop-and-capability-gated-same-operation-immediate`
  - Fixtures: `Managed bundle and dev receipts, two selected homes and endpoints, stopped/legacy/corrupt/busy results, stale offer, delayed verification, changed operation and unsupported immediate capability.`
- **integration** — Prove the extension environment, terminal session behavior, exact manager call framing and final packaged resource provenance.
  - Subjects: `native-shell-canonical-asset-and-literal-arguments`, `same-window-focus-and-cross-window-manager-admission`, `terminal-tui-close-reload-and-fresh-operation-correlation`, `migration-diagnostics-and-exact-owner-eligible-retry`, `graceful-stop-and-capability-gated-same-operation-immediate`, `qualified-target-vsix-and-host-mismatch`, `autostart-uses-verified-control-on-selected-endpoint`, `terminal-revalidates-accepted-offer-before-dependencies-or-shutdown`
  - Fixtures: `Disposable VS Code extension host and selected daemon home; native POSIX terminal, paths with spaces/Unicode/quotes, two windows, cancellation/reload, same-terminal TUI fixture, exact asset and tampered/wrong-target VSIX fixtures.`
- **live** — Record real qualification on the supported target matrix under S8 using a managed destination isolated from the host v2 daemon.
  - Subjects: `vsix-install-to-ready-to-original-terminal-tui`, `bundle-dev-startup-and-exact-upgrade-handoff`, `migration-retry-and-platform-appropriate-stop`
  - Fixtures: `Qualified macOS/Linux installer assets and platform hosts. Retain the open S4 macOS VM failure and Linux qualification coverage in S8. Windows proof remains deferred.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `startup-classifies-managed-legacy-missing-busy-and-corrupt`, `autostart-uses-verified-control-on-selected-endpoint`, `initial-settlement-and-one-reconnect-per-verified-ready-identity` |
| `ac2` | `startup-and-extension-update-prompt-exact-offer`, `dismiss-does-not-launch`, `terminal-revalidates-accepted-offer-before-dependencies-or-shutdown` |
| `ac3` | `native-shell-canonical-asset-and-literal-arguments`, `same-window-focus-and-cross-window-manager-admission`, `terminal-tui-close-reload-and-fresh-operation-correlation`, `migration-diagnostics-and-exact-owner-eligible-retry`, `graceful-stop-and-capability-gated-same-operation-immediate`, `qualified-target-vsix-and-host-mismatch` |

## 9. Alternatives considered

### 9.1 a1: Thin VS Code adapter with bounded observation — **CHOSEN**

Reuse the activation shell and read typed owner state on startup and during an observed operation.

Use one owner-provided discovery and control boundary with bounded, cancellable inspection, exact offer handoff to the terminal, and one extension-local terminal handle per installation. Reconcile completion and reconnect through selected-release readiness.

### 9.2 a2: Thin VS Code adapter with an owner observation stream

Subscribe to owner-published observation frames and recover the latest typed snapshot on reconnect.

Keep the same launch, consent, read-only discovery and manager contracts. Consume a separate owner-published, read-only stream for operation progress and reconnect and fall back to snapshots when it closes.

**Rejected because:** Covers the same criteria and contracts with an added read-only stream. The stream adds ownership and compatibility work and still needs bounded cold snapshots.

## 10. References

- **[[c1]]** `doc` `AGENTS.md`
- **[[c2]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/HLD.md`
- **[[c3]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/DEF.md`
- **[[c4]]** `analyze-bundle` `vscode-plugin/src/activation.ts:39`
- **[[c5]]** `analyze-bundle` `vscode-plugin/src/extension.ts:104`
- **[[c6]]** `analyze-bundle` `scripts/sync-client-runtime-assets.mjs:28`
- **[[c7]]** `doc` `https://code.visualstudio.com/api/references/vscode-api`
- **[[c8]]** `prior-artifact` `.insrc/artifacts/AMD-c3d71313f34bce71-1.json`
- **[[c9]]** `prior-artifact` `.insrc/artifacts/AMD-c3d71313f34bce71-2.json`
- **[[c10]]** `prior-artifact` `.insrc/artifacts/AMD-c3d71313f34bce71-3.json`
- **[[c11]]** `prior-artifact` `.insrc/artifacts/AMD-c3d71313f34bce71-4.json`
- **[[c12]]** `analyze-bundle` `src/installer/manager-entry.ts:25`
- **[[c13]]** `analyze-bundle` `src/installer/installed-receipt.ts:42`
- **[[c14]]** `analyze-bundle` `src/installer/manager.ts:170`
- **[[c15]]** `analyze-bundle` `src/installer/terminal-install.ts:52`
- **[[c16]]** `analyze-bundle` `src/installer/installed-launcher.ts:33`
- **[[c17]]** `analyze-bundle` `src/installer/operation-control.ts:102`
- **[[c18]]** `analyze-bundle` `src/installer/native.ts:17`
- **[[c19]]** `code` `.github/workflows/vscode-plugin.yml:49`
- **[[c20]]** `code` `src/shared/ipc-client.ts:218`
- **[[c21]]** `doc` `https://code.visualstudio.com/api/advanced-topics/remote-extensions`
- **[[c22]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t12.md`
- **[[c23]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/BUILD.md`
- **[[c24]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/TESTS.md`

## Citations

- **[[c1]]** `doc` `AGENTS.md`
- **[[c2]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/HLD.md`
- **[[c3]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/DEF.md`
- **[[c4]]** `analyze-bundle` `vscode-plugin/src/activation.ts:39`
- **[[c5]]** `analyze-bundle` `vscode-plugin/src/extension.ts:104`
- **[[c6]]** `analyze-bundle` `scripts/sync-client-runtime-assets.mjs:28`
- **[[c7]]** `doc` `https://code.visualstudio.com/api/references/vscode-api`
- **[[c8]]** `prior-artifact` `.insrc/artifacts/AMD-c3d71313f34bce71-1.json`
- **[[c9]]** `prior-artifact` `.insrc/artifacts/AMD-c3d71313f34bce71-2.json`
- **[[c10]]** `prior-artifact` `.insrc/artifacts/AMD-c3d71313f34bce71-3.json`
- **[[c11]]** `prior-artifact` `.insrc/artifacts/AMD-c3d71313f34bce71-4.json`
- **[[c12]]** `analyze-bundle` `src/installer/manager-entry.ts:25`
- **[[c13]]** `analyze-bundle` `src/installer/installed-receipt.ts:42`
- **[[c14]]** `analyze-bundle` `src/installer/manager.ts:170`
- **[[c15]]** `analyze-bundle` `src/installer/terminal-install.ts:52`
- **[[c16]]** `analyze-bundle` `src/installer/installed-launcher.ts:33`
- **[[c17]]** `analyze-bundle` `src/installer/operation-control.ts:102`
- **[[c18]]** `analyze-bundle` `src/installer/native.ts:17`
- **[[c19]]** `code` `.github/workflows/vscode-plugin.yml:49`
- **[[c20]]** `code` `src/shared/ipc-client.ts:218`
- **[[c21]]** `doc` `https://code.visualstudio.com/api/advanced-topics/remote-extensions`
- **[[c22]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t12.md`
- **[[c23]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/BUILD.md`
- **[[c24]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/TESTS.md`
