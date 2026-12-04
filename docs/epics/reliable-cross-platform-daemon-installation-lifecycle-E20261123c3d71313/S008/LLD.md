<!-- insrc:artifact LLD-c3d71313f34bce71-s8 -->

# LLD: STORY-c3d71313f34bce71-s8 — Qualify installation, upgrades and lifecycle across platforms

## Summary

**Epic:** `reliable-cross-platform-daemon-installation-lifecycle`
**HLD base run:** `wf-1795612799378-x1xqpi`
**HLD effective hash:** `ca69fcdcd2b0...`
**Tracker:** [insors-ai/insrc#250](https://github.com/insors-ai/insrc/issues/250)

S8 runs a single coordinated qualification cycle for both installer delivery modes and both IDE integrations, prioritizing isolated macOS and Linux guests. It ties each result to the exact candidate, private runtime, target, and evidence. Existing failures and missing target capabilities remain visible, including Linux immediate shutdown and deferred Windows qualification.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Interaction with shared contracts](#5-interaction-with-shared-contracts)
6. [Error paths](#6-error-paths)
7. [Test strategy](#7-test-strategy)
8. [Alternatives considered](#8-alternatives-considered)
9. [References](#9-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`, `s3`, `s4`, `s5`, `s6`, `s7`

S1 delivers immutable bundle/control provenance, independently pinned private Node, and interactive script-to-TUI; new evidence must name installed candidate and private runtime and verify no elevated path. S2 delivers exact repo, branch, and commit selection, prepared dev receipts, and no build/fetch on normal start; verify exact selected candidate and never silently fall back to bundle. S3 delivers live consent-driven Ollama preparation and first-install-only cleanup and retry; dependency advice and install retry must remain distinct from update and never auto-install a coding CLI. S4 supplies the authenticated IPC lifecycle, selected readiness and data lease, exact shutdown exit proof, bounded reconnect/recovery, and trusted VM time profile. Its retained T12 remains failed. The production native primitive is enabled only on macOS ARM64 and qualified binding presence, so Linux immediate refusal and Linux immediate exit are distinct subjects and the latter remains unqualified. S5 delivers committed ordered hook check/run/test, durable exit receipts, one owner and same-operation retry after migration failure; verify both delivery modes and recovery without repeating validated hooks. S6 delivers real VS Code terminal launch, selected endpoint, exact upgrade offers, diagnostics, UI startup/reconnect and install-ready TUI. S7 delivers corresponding JetBrains terminal behavior, scoped reconnect and retained diagnostics across project exit; both ARM64 host scenarios passed, while the S7 approval over T8 does not change backend and JetBrains full-suite failures. The qualification story consumes shared sc1–sc7 and owns the isolated profile/evidence/matrix only. The available ARM64 guest identities are distinct from native x64 and minimum-OS baselines; Windows is deferred and unqualified. Use earlier evidence only for its recorded candidate, target, IDE and scenario.

**Sources:**
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S001/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S002/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S003/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t12.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/evidence/t8-jetbrains-hosts.md
- src/installer/native.ts:18-25
- src/daemon/application.ts:560-563
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/LLD.md

## 2. HLD context

> See **HLD-c3d71313f34bce71** § 2. Framework summary

**Rollout phase:** F — platform qualification
**Consumes:** `sc1` (Installation and release identity), `sc2` (Manager command and operation state), `sc3` (Dependency report and consent), `sc4` (Daemon shutdown and readiness), `sc5` (Ordered upgrade hook delegation), `sc6` (Local transport and explicit installation home), `sc7` (Shared terminal installer launch)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Own the foundational manifest, controller/operation/consent/hook/transport contracts because every branch already depends on s1. Private implementation covers bootstrap, runtime/payload integrity, bundle preparation/publication, platform lock adapter and atomic install records. Later stories implement lifecycle, checks and hooks behind these contracts. The canonical scripts and interactive installer mode are shared with manual invocation and both IDEs; terminal prompts and durable results are part of this foundation. Include the selected release's installed TUI entry/assets in the payload and default successful interactive installer-to-TUI handoff. The s1 LLD must explicitly reserve ManagerAction.install to the shared terminal bootstrap script and forbid IDE-adapter invocation. DEF traceability: E20261123c3d71313:S001:FR001 and this story's DEF acceptance criteria apply unchanged. Resolve manifest runtime identity through the private live-downloaded runtime store; remove publisher duplication of tools/node and runtime archives, update probes/launchers/inventory validation and preserve digest/target checks. — owns `sc1`, `sc2`, `sc3`, `sc5`, `sc6`, `sc7`
- `s2`: Private dev checkout/branch sync, lockfile installation and native build preparation; returns the same immutable prepared candidate. It does not define a second lifecycle or migration engine. Include the selected release's installed TUI entry/assets in the payload and default successful interactive installer-to-TUI handoff. DEF traceability: E20261123c3d71313:S002:FR001 and this story's DEF acceptance criteria apply unchanged. Build with the identity-bound separately installed Node/npm; omit runtime archives/distributions from prepared dev payloads and share s1 runtime resolution.
- `s3`: Private platform dependency detection, user-level Ollama installation and agent CLI recommendations. It implements foundational reports/consent and never auto-installs agent CLIs. DEF traceability: E20261123c3d71313:S003:FR001 and this story's DEF acceptance criteria apply unchanged. Download the official pinned Ollama asset live only after consent; do not package Ollama or models. Preserve independent Node foundation ownership and disclose downloaded versus installed size.
- `s4`: Private daemon start/readiness, boot guard integration, shutdown drain/immediate exit and exit-completion launcher wrapper; transport is shared. No delivery sync/build on start and no signal/PID daemon control. DEF traceability: E20261123c3d71313:S004:FR001 and this story's DEF acceptance criteria apply unchanged. — owns `sc4`
- `s5`: Private ordered migration runner, daemon migration-only mode, blocked-state persistence, interrupted-run validation and explicit retry. Hooks alone choose data changes and recovery policy. DEF traceability: E20261123c3d71313:S005:FR001 and this story's DEF acceptance criteria apply unchanged.
- `s6`: Private VS Code native terminal open/focus/launch integration, duplicate-action handling and post-install reconnect. It invokes the shared script and leaves all install prompts/output in that terminal, including after failure. Existing ordinary lifecycle and upgrade-consent UI remains thin. Successful installation automatically enters the installed TUI in that same terminal; the IDE only reconnects/status-checks and does not require a second click. DEF traceability: E20261123c3d71313:S006:FR001 and this story's DEF acceptance criteria apply unchanged.
- `s7`: Private JetBrains native terminal open/focus/launch integration with the same script, stdin/output and post-install readiness behavior as VS Code; no independent wizard or hidden install. Preserve background activation/control and Windows IPC bridge for ordinary daemon operations. Successful installation automatically enters the installed TUI in that same terminal; the IDE only reconnects/status-checks and does not require a second click. DEF traceability: E20261123c3d71313:S007:FR001 and this story's DEF acceptance criteria apply unchanged.

## 3. Contract details

**Surface level:** internal

## 4. Data model changes

### 4.1 `Qualification run and scenario evidence` — new

A run owns one target environment and one exact candidate set. It has one or more scenario records keyed by delivery mode, IDE or manual surface, and named scenario. Each scenario belongs to exactly one run and links zero or more immutable evidence files with size and SHA-256. The run records OS version, process/kernel architecture, virtualization or translation, filesystem, baseline, IDE versions/artifact digests, private Node/npm version and runtime digest, source commit or release archive/manifest digest, timestamps, time profile and host-isolation sentinel. A result records passed, failed, unavailable or deferred, with observed behavior, reason, cleanup and relevant sanitized identity. Missing or unchecked evidence defaults to unavailable. Keep the format private, versioned and independent of daemon IPC and database schemas.

**Call sites:**
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/LLD.md:47`
- `src/installer/contracts.ts:9-52`

### 4.2 `Target matrix` — new

Prioritize the existing external-storage macOS ARM64 UTM guest and the existing Ubuntu 22.04 ARM64 OrbStack guest. Capture observed guest OS/build/arch and filesystem independently from the declared release baseline. Use the supported storage and bounded slow-VM profile, recording scratch placement and evidence capacity before admission. Ubuntu 24.04 and native x64 or older baselines still need separate evidence wherever required. Translated x64 and host smoke evidence are distinct target rows. Keep Windows native ARM64/x64 and bridge rows deferred/unqualified for this cycle. Do not advertise a target whose required native or baseline evidence is missing.

**Call sites:**
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t12.md:151`
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/LLD.md:52`

### 4.3 `Scenario coverage` — new

For each delivery mode verify clean install with no or unsuitable host Node, installed private runtime, exact upgrade and no fallback, ordinary startup without rebuild/sync, graceful stop/restart with exact readiness and exit proof, migration check/run/test, interruption and explicit same-operation retry, and existing/missing/declined/accepted Ollama states with coding CLI advice only. Exercise both IDEs' autostart, exact upgrade accept/decline, manual actions and visible shared terminal with same-terminal TUI, including close/reopen and failure diagnostics. Include corrupt payload, journal and stale-offer negatives, owner/lease and launch receipt races, and interpreter/path/native module checks. On macOS ARM64 test escalation after the matching graceful drain and prove exit and real store reopen. On Linux verify unsupported immediate refusal and unchanged owner/operation; keep the required immediate-exit case unavailable. Keep Windows Protocol 2 and named-pipe cases documented for deferred qualification.

**Call sites:**
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t12.md:181`
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/BUILD.md`
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/evidence/t8-jetbrains-hosts.md:65`
- `src/installer/native.ts:18-25`
- `src/installer/__tests__/vscode-host-installer.test.ts:138`
- `src/installer/__tests__/jetbrains-host-installer.test.ts:218`

### 4.4 `Isolation and acceptance` — new

Allocate a disposable fixture root with explicit installation home, daemon endpoint, operation ownership, repository and IDE profiles. Reject the host v2 home and endpoint before mutation, and capture before/after host sentinels. Use the existing Node coordinator, packaged IDE host drivers and target-native runtime probe; validate real-store LMDB and Lance reopen and representative DuckDB/parser imports in owned processes. Keep positive product IPC exit proof distinct from test process disposal. A target qualifies only when every required exact row passes and owned cleanup is positively confirmed. Reuse historical evidence only when target baseline, candidate/runtime/IDE digests, test subject and execution scope match; otherwise cite it as historical. Keep release acceptance gated by required missing rows and preserve S4 and S7 failures in the evidence trail.

**Call sites:**
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/LLD.md:62`
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/evidence/t8-jetbrains-hosts.md:83`
- `src/daemon/application.ts:560-563`

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc1` | consumes | Record candidate manifest, archive or dev source identity, selected installation and independently verified private Node/npm. |
| `sc2` | consumes | Exercise real manager inspect, exact upgrade offer and operation lifecycle. Observe install only via the shared terminal bootstrap. |
| `sc3` | consumes | Cover actual dependency consent and preparation with isolated endpoints. Preserve no automatic coding CLI installation. |
| `sc4` | consumes | Bind readiness, shutdown acceptance, exact exit proof, released ownership and successor identity. Record platform immediate availability independently. |
| `sc5` | consumes | Observe ordered hooks and durable receipts, same-operation retry and no rerun of already tested hook stages. |
| `sc6` | consumes | Resolve the exact private installation home and Unix endpoint and refuse host-owned paths. Keep deferred Windows transport coverage identified. |
| `sc7` | consumes | Drive both existing packaged IDEs through their native terminal adapters and prove use of the same installer script and readiness-to-TUI handoff. |

## 6. Error paths

**Error cases**

- **Host-managed home or endpoint resolves into the sentinel scope** (recoverable)
  - Detection: Compare canonical home, endpoint, and test ownership marker to host sentinel and fixture root before launching any process.
  - Response: Refuse the row before mutation and retain sanitized diagnostics.
  - User impact: Target receives no qualification from the unsafe setup.
- **Missing target, qualified capability, or native baseline** (recoverable)
  - Detection: Compare captured OS, architecture, filesystem and installed capability to the exact target manifest and required row.
  - Response: Record unavailable or deferred with the missing prerequisite. Verify a safe unsupported response separately when the row can run.
  - User impact: The affected release target or capability stays unqualified.
- **Wrong or drifting candidate, runtime, IDE package or evidence** (recoverable)
  - Detection: Validate exact artifact digests and source IDs before and after the scenario, including the evidence manifest.
  - Response: Reject the mismatched run from any release acceptance. Preserve its logs as invalidated evidence and rerun in a fresh owned fixture.
  - User impact: Candidate drift cannot cause release of an unverified build.
- **Case timeout, interrupted output or uncertain cleanup** (recoverable)
  - Detection: The canonical coordinator deadline expires, final records are missing, or owned process and endpoint closure cannot be proven.
  - Response: Keep the observed failure and logs and stop conflicting admissions. Requeue unstarted rows only after confirmed cleanup.
  - User impact: A timed out or unfinished scenario remains visible with no pass credit.
- **Ordinary IDE IPC or explicit shutdown loses its bound identity** (recoverable)
  - Detection: Compare selected release, owner, operation, session and successor readiness or exit records.
  - Response: Record the actual refusal or uncertain outcome and check exactly owned cleanup. Do not count socket loss as successful exit.
  - User impact: The affected start, restart or stop row fails.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A Linux daemon is draining and the qualifying immediate primitive is unavailable. | Graceful operation continues under its original identity, the unsupported request is safely refused, and native immediate exit remains unavailable. |
| A previously passed fixture used a different source, target, IDE or runtime artifact. | Render it as historical evidence without filling the required current row. |
| The UTM USB path is slower than a fixture deadline and alternate scratch is available. | Record the original timeout, verify approved profile and owned scratch, and preserve distinct environment provenance for the recheck. |
| Windows execution is explicitly deferred. | Render native and transport rows as deferred/unqualified without inventing pass or fail observations. |
| IDE process closes while the existing manager owns an upgrade or shutdown. | Observe that the existing owner holds the operation; reopened IDE reconnects to the same operation and consumption of durable diagnostics. |

## 7. Test strategy

**Test framework:** `The repository's Node 22 node:test coordinator with TAP and confirmed scope cleanup, existing packaged VS Code and JetBrains host fixtures, focused JetBrains JUnit, and existing target-native runtime qualification probes.`

**Test levels**

- **unit** — Prove exact-match evidence admission, per-scenario accounting, and explicit unavailable and deferred disposition.
  - Subjects: `exact-evidence-identity-and-provenance`, `matrix-required-row-and-status-accounting`, `owned-cleanup-and-host-sentinel-gate`
- **contract** — Verify the S8 recording rules against observable installer, lifecycle and IDE contracts without changing the shipped APIs.
  - Subjects: `lifecycle-exact-exit-and-target-immediate-eligibility`, `shared-terminal-and-selected-endpoint`, `migration-retry-and-ordered-hook-receipt`
  - Fixtures: `Existing installer manager and operation evidence fixtures`, `Published control and native runtime probes`
- **integration** — Exercise real packaged installer and IDE consumers for both delivery modes with isolated resources.
  - Subjects: `bundle-and-dev-private-runtime-and-exact-upgrade`, `vscode-packaged-terminal-startup-consent-and-tui`, `jetbrains-packaged-terminal-startup-consent-and-tui`, `live-lifecycle-restart-migration-and-dependency-faults`
  - Fixtures: `Verified target runtime and distinct candidate/predecessor payloads`, `Existing VS Code and JetBrains packaged host tests with disposable profiles`
- **smoke** — Complete one coordinated native qualification cycle and preserve precise environment provenance and outstanding rows.
  - Subjects: `macos-utm-combined-qualification-with-native-immediate-and-store-reopen`, `linux-orbstack-combined-qualification-with-explicit-immediate-refusal`, `deferred-windows-and-unavailable-native-baselines`, `s4-and-s7-regression-and-full-suite-evidence`
  - Fixtures: `Existing macOS ARM64 UTM guest on external storage`, `Existing Linux ARM64 OrbStack guest, plus any available exact release baseline`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `exact-evidence-identity-and-provenance`, `bundle-and-dev-private-runtime-and-exact-upgrade`, `lifecycle-exact-exit-and-target-immediate-eligibility`, `migration-retry-and-ordered-hook-receipt`, `macos-utm-combined-qualification-with-native-immediate-and-store-reopen`, `linux-orbstack-combined-qualification-with-explicit-immediate-refusal`, `deferred-windows-and-unavailable-native-baselines` |
| `ac2` | `shared-terminal-and-selected-endpoint`, `vscode-packaged-terminal-startup-consent-and-tui`, `jetbrains-packaged-terminal-startup-consent-and-tui`, `deferred-windows-and-unavailable-native-baselines` |
| `ac3` | `owned-cleanup-and-host-sentinel-gate`, `matrix-required-row-and-status-accounting`, `live-lifecycle-restart-migration-and-dependency-faults`, `s4-and-s7-regression-and-full-suite-evidence` |

## 8. Alternatives considered

### 8.1 a1: Per-target qualification manifest — **CHOSEN**

One immutable target-run manifest links the existing evidence for each exact scenario and records the resulting release qualification.

Bind a target-run manifest to the candidate, runtimes, platform, IDE artifacts, and profile. Each named scenario declares result and immutable evidence references. Existing harness logs remain authoritative for execution. Render the release matrix from validated manifests and retain outstanding coverage.

### 8.2 a2: Independent scenario attestations with a derived index

Write an independently immutable record and evidence digest for every scenario, then derive target readiness from those records.

Reuse the same owner implementations and harnesses, with immutable scenario attestations each repeating exact candidate and platform identity. Derive target qualification only after checking completeness, matching provenance, retained files, and cleanup across all required records.

**Rejected because:** It can satisfy the same isolation, IDE and shared-contract requirements, but repeated provenance and a separate reconciliation layer increase the chance of combining the wrong runs.

## 9. References

- **[[c1]]** `prior-artifact` `HLD-c3d71313f34bce71`
- **[[c2]]** `doc` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/DEF.md:207-221`
- **[[c3]]** `code` `src/installer/contracts.ts:9-52`
- **[[c4]]** `code` `src/installer/native.ts:18-25`
- **[[c5]]** `doc` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t12.md:145-227`
- **[[c6]]** `doc` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/BUILD.md`
- **[[c7]]** `doc` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/BUILD.md`
- **[[c8]]** `doc` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/evidence/t8-jetbrains-hosts.md:65-104`
- **[[c9]]** `code` `src/installer/__tests__/vscode-host-installer.test.ts:138`
- **[[c10]]** `code` `src/installer/__tests__/jetbrains-host-installer.test.ts:218-222`
- **[[c11]]** `doc` `docs/testing.md`
- **[[c12]]** `doc` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S001/BUILD.md`
- **[[c13]]** `doc` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S002/BUILD.md`
- **[[c14]]** `doc` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S003/BUILD.md`

## Citations

- **[[c1]]** `prior-artifact` `HLD-c3d71313f34bce71`
- **[[c2]]** `doc` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/DEF.md:207-221`
- **[[c3]]** `code` `src/installer/contracts.ts:9-52`
- **[[c4]]** `code` `src/installer/native.ts:18-25`
- **[[c5]]** `doc` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t12.md:145-227`
- **[[c6]]** `doc` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/BUILD.md`
- **[[c7]]** `doc` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/BUILD.md`
- **[[c8]]** `doc` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/evidence/t8-jetbrains-hosts.md:65-104`
- **[[c9]]** `code` `src/installer/__tests__/vscode-host-installer.test.ts:138`
- **[[c10]]** `code` `src/installer/__tests__/jetbrains-host-installer.test.ts:218-222`
- **[[c11]]** `doc` `docs/testing.md`
- **[[c12]]** `doc` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S001/BUILD.md`
- **[[c13]]** `doc` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S002/BUILD.md`
- **[[c14]]** `doc` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S003/BUILD.md`
