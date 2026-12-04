<!-- insrc:artifact PLAN-c3d71313f34bce71-s7 -->

# Plan: STORY-c3d71313f34bce71-s7

## Summary

**Epic:** `reliable-cross-platform-daemon-installation-lifecycle`
**LLD run:** `wf-1796368952184-dlk1wv`
**LLD effective hash:** `ca69fcdcd2b0...`

Build verified installer packaging and one application binding for the selected macOS or Linux daemon. Wire the shared native terminal, exact upgrade offers and lifecycle actions onto the existing controller. Check each task with surrounding tests, then run the full JetBrains and repository suites after all tasks are built and submit a single story-level build for approval. Use isolated homes for local host validation and carry full VM qualification into S8.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`, `s3`, `s4`, `s5`, `s6`

S1 owns release, runtime, lock and payload verification. S7 must use the selected control and package the canonical installer without bundling Node or building a second control plane. S2 owns dev provenance and exact source selection. Present both bundle and dev offers using the owner-provided offer ID, leaving delivery resolution to the manager. S3 owns Ollama consent and first-install cleanup, with dependency choices inside the terminal, no agent CLI auto-install, and positive owner evidence for a new post-cleanup operation. S4 owns application readiness, daemon exit evidence and IPC shutdown. The approved standalone prerequisite supplies optional exact live-drain proof. S4 T12 is open and immediate native stop is evidenced on macOS ARM64. Linux graceful evidence is focused and broader VM qualification remains open. S5 owns hooks, retained candidate and migration recovery. Use owner diagnostics and the eligible same-operation retry, and leave hook execution to the manager. S6 establishes canonical POSIX discovery, exact terminal offer handoff, verified asset/MCP selection and host fixtures. S6 is approved with override, with review findings still open. JetBrains must keep observation disposal separate from an admitted manager, distinguish an idle retained shell from an active terminal job, and allow recovery after transient upgrade discovery. The VS Code fixture used adjusted observation timings, so S7 should exercise the shipped timing path. S2 and S3 are complete with workflow overrides and passing recorded tests. Windows implementation and platform release qualification remain deferred. The S7 impact review found four integration details. Existing install intent correlation is scoped to first install. An upgrade joins the owner result by the exact launch operation ID and checks readiness on its accepted candidate release. Retry Install preflight can verify the interrupted operation, while the shared script takes only a fresh launch ID and independently re-inspects and confirms the currently eligible cleanup. The main JetBrains gateway, persistent Connections lanes, Debug status, onboarding and MCP registration have distinct call sites that must consume one verified installation. JetBrains asset staging currently omits release.json and does not track the qualified source directory and target as Gradle inputs. A default-home daemon alongside a managed installation in a different home and consecutive target changes are necessary regression cases. For planning, use the existing qualification claims only for their recorded targets. The native Linux graceful path and the absence of immediate capability belong in the JetBrains host validation. S4 T12 remains open for combined qualification. S6's 93 passing host cases are prior evidence, and the three limitations reported in its review are explicit S7 acceptance cases. The existing host v2 daemon remains isolated from all fixtures.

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
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/LLD.md
- docs/testing.md

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Stage and verify JetBrains installer assets | M | — | — | integration: mac-linux-qualified-zip-asset-parity-and-terminal-disabled-gateway; integration: gradle-rebuild-replaces-verified-installer-resources-in-final-zip | [[c9]] [[c10]] [[c11]] |
| 2 | **`t2`** Add verified installer inspection and manager dispatch | M | — | `t1` | unit: busy-corrupt-unmanaged-and-cross-window-mutation-admission; unit: operation-retry-launch-correlation-and-drain-proof-shape; integration: installed-manager-remains-independent-of-disposed-or-timed-out-observer | [[c2]] [[c4]] [[c5]] [[c8]] [[c10]] [[c11]] |
| 3 | **`t3`** Coordinate startup and one-shot daemon routing | M | — | `t2` | unit: startup-selects-autostarts-and-reconnects-one-verified-instance; unit: busy-corrupt-unmanaged-and-cross-window-mutation-admission | [[c2]] [[c5]] [[c6]] [[c10]] [[c11]] |
| 4 | **`t4`** Rebind Connections, Debug, onboarding and MCP | M | — | `t3` | integration: alternate-home-rebinds-all-jetbrains-clients-and-retires-old-connections | [[c2]] [[c6]] [[c10]] [[c11]] |
| 5 | **`t5`** Wire native Terminal install and Retry Install | M | — | `t1`, `t3` | unit: same-widget-duplicate-focus-and-idle-shell-allows-new-action; unit: operation-retry-launch-correlation-and-drain-proof-shape; integration: owner-correlated-install-cleanup-and-exact-migration-retry; integration: retry-install-rechecks-cleanup-id-and-launches-with-fresh-id | [[c2]] [[c3]] [[c7]] [[c10]] [[c11]] |
| 6 | **`t6`** Wire startup upgrade offers and exact upgrade completion | M | — | `t3`, `t5` | unit: startup-offer-transient-failure-retries-and-dismissal-opens-no-terminal; integration: exact-bundle-dev-offers-stale-consent-refuses-before-terminal-changes; integration: upgrade-owner-result-matches-exact-launch-and-accepted-candidate | [[c2]] [[c3]] [[c4]] [[c7]] [[c10]] [[c11]] |
| 7 | **`t7`** Wire daemon lifecycle actions and migration retry | M | — | `t2`, `t3` | unit: operation-retry-launch-correlation-and-drain-proof-shape; integration: owner-correlated-install-cleanup-and-exact-migration-retry; integration: graceful-default-and-confirmed-exact-immediate-with-shipped-timings | [[c5]] [[c6]] [[c8]] [[c10]] [[c11]] |
| 8 | **`t8`** Validate JetBrains installer flows in isolated hosts | L | — | `t4`, `t6`, `t7` | integration: mac-linux-qualified-zip-asset-parity-and-terminal-disabled-gateway; integration: native-terminal-shared-script-original-tui-then-idle-shell-retry-or-upgrade; integration: project-close-and-ide-reload-during-start-stop-restart-reconciles-without-replay; integration: owner-correlated-install-cleanup-and-exact-migration-retry; integration: graceful-default-and-confirmed-exact-immediate-with-shipped-timings; integration: alternate-home-rebinds-all-jetbrains-clients-and-retires-old-connections; smoke: scoped-jetbrains-and-installed-owner-host-regressions-with-cleanup; smoke: full-jetbrains-and-repository-suites-after-all-tasks-are-built | [[c1]] [[c7]] [[c8]] [[c9]] [[c10]] [[c11]] [[c13]] |

### 2.1 TASK-c3d71313f34bce71-s7-t1 — Stage and verify JetBrains installer assets

At the Gradle resource boundary, stage the exact qualified POSIX script, installer manifest and release descriptor. Verify the selected target and script capability, track sources and target as inputs, and check the final ZIP/JAR. Keep development packages usable without managed assets.

**Acceptance checks:**
- Changing the input bytes or target refreshes all three installer resources without cleaning the build.
- Removing qualified inputs removes generated and processed installer resources. The legacy IPC path remains loadable.
- The final plugin archive rejects missing, duplicate, stale or mismatched installer entries, including wrong release or control digests.

### 2.2 TASK-c3d71313f34bce71-s7-t2 — Add verified installer inspection and manager dispatch

Use the canonical inspector and installed manager with validated selection, exact wire framing and bounded read-only observation. Keep dispatched mutating commands independent of project, plugin and IDE observer lifetime, with private diagnostics and no replay.

**Acceptance checks:**
- Shipped snapshots validate host, installation, release, endpoint, executable containment and request or proof identity.
- The installed manager receives one bounded NDJSON request under verified private Node, and read-only upgrade replies decode the offer from state.message.
- Disposing or timing out an observer leaves an admitted mutation running. Reopen reconciles owner evidence without a second dispatch.

### 2.3 TASK-c3d71313f34bce71-s7-t3 — Coordinate startup and one-shot daemon routing

Use one application-scoped readiness stream. Admit startup once for a verified stopped installation, observe later readiness and route normal gateway RPC through the verified Unix endpoint. Preserve the explicit legacy compatibility route.

**Acceptance checks:**
- Duplicate projects share startup admission and one observed identity. A selected ready daemon connects without another start.
- Busy, blocked, uncertain and unmanaged observations retain their designed action boundaries. A later verified daemon instance or endpoint replaces the old binding.
- A managed binding coexists with an isolated default-home v2 fixture without routing managed gateway reads or mutations to the legacy socket.

### 2.4 TASK-c3d71313f34bce71-s7-t4 — Rebind Connections, Debug, onboarding and MCP

Make daemon-facing paths outside the main gateway consume the same application binding. Retire previous Connections lanes and authority, discard obsolete results, and refresh Debug, onboarding and managed MCP when a new verified identity becomes ready.

**Acceptance checks:**
- Changing the verified instance or endpoint closes obsolete persistent lanes before admitting replacement Connections operations.
- Debug and onboarding observe the selected identity, and old asynchronous completions cannot replace newer state.
- Managed MCP uses the verified Node and release entry, explicit home and installation ID, and project CWD. Missing entry leaves managed wiring unavailable and the legacy writer cannot overwrite the managed registration.

### 2.5 TASK-c3d71313f34bce71-s7-t5 — Wire native Terminal install and Retry Install

Run the one verified canonical installer invocation in the optional project Terminal. Own the exact widget and foreground binding, leave the shell open after completion, and preserve installed TUI handoff and explicit first-install recovery.

**Acceptance checks:**
- A successful first install opens the TUI in the original widget, with owner launch match verifying readiness. Failure or cancellation opens no TUI.
- A duplicate active invocation focuses its widget. Command-scoped retirement keeps the idle shell open and permits a fresh eligible action. Uncertain delivery permits focus and a separate fresh action only after positive owner admission.
- Retry Install rechecks the current cleanup identity before native launch, passes a fresh ID and lets the terminal independently confirm eligible cleanup.
- Without Terminal, ordinary plugin functionality remains available. A verified manual command is offered only for a verified script and literal arguments.

### 2.6 TASK-c3d71313f34bce71-s7-t6 — Wire startup upgrade offers and exact upgrade completion

Check for upgrades after startup settles, validate the offer on the selected installation and run accepted offers through the verified terminal with the exact offer ID. Keep prompt, command and durable outcome state distinct.

**Acceptance checks:**
- Transient offer lookup retries in eligible state with bounded backoff. Successful no-offer and dismissal settle separately from error. Dismissal opens no terminal and does not repeat the same offer within the activation.
- An explicit accepted bundle or dev offer is bound to the current selection and exact target; changes fail before terminal-side dependency changes or shutdown.
- Verified upgrade completion requires a matching successful owner result and readiness on the accepted candidate, including when the install-specific launch match is uncorrelated. Other operations and releases cannot satisfy it.

### 2.7 TASK-c3d71313f34bce71-s7-t7 — Wire daemon lifecycle actions and migration retry

Surface start, graceful stop and restart in JetBrains, and reconcile owner results. Offer immediate override only with fresh exact drain proof and separate confirmation. Expose eligible same-operation migration retry with owner diagnostics.

**Acceptance checks:**
- Start, stop and restart report success only from matching owner evidence. Disposal leaves work running and reopening does not replay it.
- Graceful IPC remains the default. An immediate acknowledgment is progress, and stale or absent proof leaves the graceful path. No PID or signal fallback is used.
- Migration retry names the eligible blocked operation, preserves hook diagnostics and observes the owner-selected candidate becoming ready.

### 2.8 TASK-c3d71313f34bce71-s7-t8 — Validate JetBrains installer flows in isolated hosts

Exercise the built plugin in disposable macOS and Linux JetBrains host fixtures under shipped polling and deadlines, with both delivery modes and the existing ordinary gateway. Record real host capability and any outstanding qualification evidence.

**Acceptance checks:**
- Verify packaged native terminal handoff, kept shell, eligible follow-on action, exact offer and retries, and selected-client reconnect on an isolated managed home alongside a legacy fixture.
- Demonstrate project close and IDE reload across admitted lifecycle work, graceful completion, and exact immediate proof present or absent as supported by the fixture target.
- Cover terminal failure and cancellation with no TUI, earlier lookup failure and subsequent offer, missing optional Terminal with ordinary IPC, and confirmed cleanup of disposable fixture processes and files.
- Run scoped host checks while building this task. After all tasks are built, run combined story validation once, record failures and cleanup, and submit one story-level build approval. Full VM and release qualification remains in S8.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| startup-selects-autostarts-and-reconnects-one-verified-instance | `t3` |
| startup-offer-transient-failure-retries-and-dismissal-opens-no-terminal | `t6` |
| same-widget-duplicate-focus-and-idle-shell-allows-new-action | `t5` |
| busy-corrupt-unmanaged-and-cross-window-mutation-admission | `t2`, `t3` |
| mac-linux-qualified-zip-asset-parity-and-terminal-disabled-gateway | `t1`, `t8` |
| exact-bundle-dev-offers-stale-consent-refuses-before-terminal-changes | `t6` |
| operation-retry-launch-correlation-and-drain-proof-shape | `t2`, `t5`, `t7` |
| gradle-rebuild-replaces-verified-installer-resources-in-final-zip | `t1` |
| upgrade-owner-result-matches-exact-launch-and-accepted-candidate | `t6` |
| native-terminal-shared-script-original-tui-then-idle-shell-retry-or-upgrade | `t8` |
| project-close-and-ide-reload-during-start-stop-restart-reconciles-without-replay | `t8` |
| owner-correlated-install-cleanup-and-exact-migration-retry | `t5`, `t7`, `t8` |
| graceful-default-and-confirmed-exact-immediate-with-shipped-timings | `t7`, `t8` |
| alternate-home-rebinds-all-jetbrains-clients-and-retires-old-connections | `t4`, `t8` |
| retry-install-rechecks-cleanup-id-and-launches-with-fresh-id | `t5` |
| scoped-jetbrains-and-installed-owner-host-regressions-with-cleanup | `t8` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/LLD.md:27`
- **[[c2]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/LLD.md:84`
- **[[c3]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/LLD.md:108`
- **[[c4]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/LLD.md:130`
- **[[c5]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/LLD.md:151`
- **[[c6]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/LLD.md:177`
- **[[c7]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/LLD.md:192`
- **[[c8]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/LLD.md:201`
- **[[c9]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/LLD.md:211`
- **[[c10]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/LLD.md:241`
- **[[c11]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/LLD.md:286`
- **[[c13]]** `doc` `docs/testing.md`
