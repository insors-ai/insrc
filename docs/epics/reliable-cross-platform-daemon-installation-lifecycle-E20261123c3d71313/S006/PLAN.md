<!-- insrc:artifact PLAN-c3d71313f34bce71-s6 -->

# Plan: STORY-c3d71313f34bce71-s6

## Summary

**Epic:** `reliable-cross-platform-daemon-installation-lifecycle`
**LLD run:** `wf-1796189768964-cy9dxs`
**LLD effective hash:** `ca69fcdcd2b0...`

Build the VS Code adapter around owner-provided cold discovery, typed readiness and recovery, and exact-offer terminal handoff shared with S7. These owner capabilities, launch-to-operation correlation after initial-install cleanup, and qualified script inputs are prerequisites for the affected integration paths. Validate the adapter with surrounding host tests per task and one combined scoped host run, including host counterparts to the LLD live scenarios. S8 retains macOS/Linux VM and platform release qualification, and Windows remains deferred.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`, `s3`, `s4`, `s5`

- S1 private Node/control verification and one-target qualified scripts govern manager launch and VSIX staging. The extension consumes a shared discovery/inspection prerequisite for uninstalled, stopped and already managed homes. Release jobs must supply the appropriate owner-published assets.
- S2 exact dev source receipts and bundle descriptors use the same control resolver. Plan adapter contract coverage for both forms and preserve the accepted offer identity and configured delivery through launch.
- S3 dependency detection and consent stay in the terminal. Initial-install cleanup can create a fresh operation ID, which requires an owner-projected association for observation. Install recovery re-enters the shared terminal; upgrade retry preserves its original operation.
- S4 supplies selected-instance readiness, graceful shutdown and live same-operation escalation. VS Code's coarse reachability must not be treated as exact managed readiness. S4 T12 remains failed on the recorded macOS VM fixture. Broader Linux qualification remains open, immediate exit is currently qualified only on macOS ARM64, and Windows is deferred.
- S5 completed at 31309c007 with 7/7 tasks validated and 49 focused macOS host tests passing. Consume its original-operation retry and owner-projected hook diagnostics. Leave retained proof, candidate selection and launch reconciliation with the manager.
- In the extension, existing activation, IPC, onboarding and configuration reads have reusable seams. Reconnect by exact selected installation/release/instance and route all relevant application IPC to its endpoint, including timeout/streaming calls. Preserve ordinary unmanaged connectivity while disabling managed mutations for that selection.

**Sources:**
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/LLD.md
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
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/evidence/t7-host-validation.md

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Bind the shared installer control to the selected installation | M | — | — | unit: selected-control-discovery-matrix-and-read-only-missing-home; integration: installed-manager-uses-verified-runtime-selected-home-and-bounded-identity-matched-frames | [[c1]] [[c2]] [[c3]] |
| 2 | **`t2`** Reuse startup and reconnect on verified readiness | M | — | `t1` | unit: startup-classifies-managed-legacy-missing-busy-and-corrupt; integration: autostart-uses-verified-control-on-selected-endpoint; integration: initial-settlement-and-one-reconnect-per-verified-ready-identity | [[c2]] [[c4]] [[c5]] |
| 3 | **`t3`** Verify target-matched installer assets in the VSIX | M | — | — | integration: qualified-target-vsix-and-host-mismatch; integration: vsix-rejects-missing-fixture-corrupt-and-wrong-target-assets | [[c6]] [[c7]] |
| 4 | **`t4`** Launch and reuse the native installer terminal | M | — | `t1`, `t3` | integration: native-shell-canonical-asset-and-literal-arguments; integration: same-window-focus-and-cross-window-manager-admission; integration: terminal-revalidates-accepted-offer-before-dependencies-or-shutdown | [[c8]] [[c9]] [[c6]] |
| 5 | **`t5`** Wire VS Code lifecycle, upgrade and recovery actions | M | — | `t2`, `t4` | unit: startup-and-extension-update-prompt-exact-offer; unit: dismiss-does-not-launch; integration: terminal-tui-close-reload-and-fresh-operation-correlation; integration: migration-diagnostics-and-exact-owner-eligible-retry; integration: graceful-stop-and-capability-gated-same-operation-immediate | [[c4]] [[c8]] [[c10]] [[c11]] |
| 6 | **`t6`** Validate the composed VS Code installer paths | M | — | `t5` | integration: composed-host-vsix-install-to-ready-to-original-terminal-tui; integration: composed-host-bundle-dev-startup-and-exact-upgrade-handoff; integration: composed-host-migration-retry-and-platform-appropriate-stop; smoke: combined-scoped-vscode-and-surrounding-installer-host-regression-with-cleanup | [[c4]] [[c6]] [[c8]] [[c10]] [[c11]] [[c12]] |

### 2.1 TASK-c3d71313f34bce71-s6-t1 — Bind the shared installer control to the selected installation

Adapt owner-provided cold discovery, typed inspection and installed manager launch to VS Code. Require the owner prerequisites for the affected cases. Keep control verification, shell-free child launch input, and bounded protocol results at the adapter boundary.

**Acceptance checks:**
- Bounded, read-only discovery distinguishes missing, managed stopped/ready, busy/blocked, corrupt/uncertain, and unmanaged/unsupported. A fresh home requires neither a daemon process nor a private Node executable.
- Launch only the exact owner-verified selected bundle or dev manager with its private runtime and canonical home/ID. Validate bounded NDJSON framing, matching installation and operation, timeout and cancellation. Missing or incompatible owner capability fails visibly.
- Project typed active/last operation, ready instance and exact retry eligibility without opening owner files, journals or a native control handle from the extension.

### 2.2 TASK-c3d71313f34bce71-s6-t2 — Reuse startup and reconnect on verified readiness

Integrate nonblocking activation and owner-approved autostart; route existing daemon clients and once-per-ready-instance reconnection to the selected endpoint and verified MCP entry.

**Acceptance checks:**
- The bounded startup probe and one initial settlement keep the extension responsive. Only a verified eligible managed stopped state triggers one autostart. A missing installation may offer Install, and busy/blocked, corrupt and unmanaged states cannot initiate a competing mutation.
- Ordinary status/RPC, custom-timeout config calls and streaming use the resolved context. Preserve ordinary connectivity for the existing unmanaged context while keeping managed actions unavailable there.
- Each newly verified selected installation/release/instance triggers deduplicated status/settings, registration/onboarding and managed MCP rebinding. Ignore stale async results after selection change or reload.

### 2.3 TASK-c3d71313f34bce71-s6-t3 — Verify target-matched installer assets in the VSIX

Consume the owner's qualified installer and metadata input in VS Code release packaging and verify final packaged bytes against each declared target. Expose asset capability to the terminal adapter.

**Acceptance checks:**
- Release jobs supply qualified owner assets and verify target, publication label, script version, digest and byte count in the final VSIX. Each admitted advertised target has its own matching manual installer bytes.
- Missing, fixture, corrupt or wrong-target assets cannot make a package advertise installation for that target. Development packages without release assets can still use ordinary IPC and report install unavailable.
- VSIX assets exclude private Node and Ollama bytes and retired installer names. S8 owns target matrix release qualification.

### 2.4 TASK-c3d71313f34bce71-s6-t4 — Launch and reuse the native installer terminal

Bind Install and exact-offer Upgrade to the canonical qualified terminal command, keeping interactive prompting and TUI with the shared script. Implement launch ownership and terminal lifetime in the extension window.

**Acceptance checks:**
- Verify selected host/terminal/home access and packager capability before launch. Use the appropriate native shell, literal argument encoding and one command with explicit home, installation ID and launch ID. Preserve spaces, Unicode and quotes.
- Upgrade passes the accepted offer ID as an expectation to the script owner. A changed offer is rejected before dependency handling or shutdown by the shared script; dismiss launches nothing. The terminal owns confirmation, Ollama consent and the TUI.
- Same-window repeats focus the positively bound terminal while it is installing or hosting the TUI. Cross-window attempts can open terminals before manager admission; only the admitted mutation owns the operation. Reload and close never replay or infer success from terminal status.
- Report terminal or context failure visibly. Offer an exact manual command only when its shell and target-qualified assets can be verified in that context.

### 2.5 TASK-c3d71313f34bce71-s6-t5 — Wire VS Code lifecycle, upgrade and recovery actions

Connect activation and the existing command/status surfaces to startup upgrade offers, typed operation progress, explicit retry and owner-backed lifecycle controls. Consume the terminal handle and reconcile durable outcomes.

**Acceptance checks:**
- Each eligible startup, including an extension upgrade, checks the selected delivery for an exact offer. Explicit Upgrade opens the verified terminal handoff. Busy, corrupt or unmanaged selections cannot launch a competing mutation.
- Show owner diagnostics including hook ID, version and stage when available. Retry Migration submits the exact eligible blocked operation ID to the verified installed manager. Retry Install invokes terminal cleanup, and replacement operation correlation is taken only from owner state.
- Start, graceful stop and restart report verified results. Immediate override is separately confirmed and sends the existing operation ID to a matching live drain only when supported. Unsupported, stale or uncertain owner results preserve graceful progress and allow later inspection.
- Use bounded observation and reconcile on terminal close or reload. Install/upgrade success requires matching owner completion and current selected-release readiness.

### 2.6 TASK-c3d71313f34bce71-s6-t6 — Validate the composed VS Code installer paths

Require the installed shared owner surfaces for the affected conditions, then run one combined scoped check of the completed adapter in a real extension host with disposable installed bundle and dev fixtures. Preserve surrounding installer regressions and record platform evidence limits for S8.

**Acceptance checks:**
- Exercise startup, exact offer dismissal/revalidation, terminal input and original-terminal TUI, selected endpoint reconnect, installation/upgrade recovery, and operation-bound graceful/immediate lifecycle using the approved owner surface where applicable.
- Verify final VSIX resource parity and run the combined surrounding VS Code and backend installer host tests with recorded results and cleanup.
- Leave composed validation open if a required owner surface is unavailable. Record absent platform capabilities accurately. macOS/Linux VM and release qualification remain with S8, and Windows is deferred.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| startup-classifies-managed-legacy-missing-busy-and-corrupt | `t1`, `t2` |
| autostart-uses-verified-control-on-selected-endpoint | `t1`, `t2` |
| initial-settlement-and-one-reconnect-per-verified-ready-identity | `t2` |
| startup-and-extension-update-prompt-exact-offer | `t5` |
| dismiss-does-not-launch | `t5` |
| terminal-revalidates-accepted-offer-before-dependencies-or-shutdown | `t4`, `t6` |
| migration-diagnostics-and-exact-owner-eligible-retry | `t1`, `t5`, `t6` |
| graceful-stop-and-capability-gated-same-operation-immediate | `t5`, `t6` |
| native-shell-canonical-asset-and-literal-arguments | `t3`, `t4` |
| same-window-focus-and-cross-window-manager-admission | `t4` |
| terminal-tui-close-reload-and-fresh-operation-correlation | `t5`, `t6` |
| qualified-target-vsix-and-host-mismatch | `t3`, `t4` |
| vsix-install-to-ready-to-original-terminal-tui | `t6` |
| bundle-dev-startup-and-exact-upgrade-handoff | `t6` |
| migration-retry-and-platform-appropriate-stop | `t6` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/LLD.md:187`
- **[[c2]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/LLD.md:78`
- **[[c3]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/LLD.md:143`
- **[[c4]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/LLD.md:201`
- **[[c5]]** `analyze-bundle` `src/shared/ipc-client.ts:218`
- **[[c6]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/LLD.md:242`
- **[[c7]]** `analyze-bundle` `scripts/sync-client-runtime-assets.mjs:33`
- **[[c8]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/LLD.md:216`
- **[[c9]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/LLD.md:165`
- **[[c10]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/LLD.md:230`
- **[[c11]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/LLD.md:252`
- **[[c12]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/LLD.md:323`
