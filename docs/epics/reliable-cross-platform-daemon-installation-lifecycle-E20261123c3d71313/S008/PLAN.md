<!-- insrc:artifact PLAN-c3d71313f34bce71-s8 -->

# Plan: STORY-c3d71313f34bce71-s8

## Summary

**Epic:** `reliable-cross-platform-daemon-installation-lifecycle`
**LLD run:** `wf-1796407891961-3dbewt`
**LLD effective hash:** `ca69fcdcd2b0...`

Build S8 around verifiable target-run evidence and the existing installer and IDE qualification entry points. Validate the runner, trusted timing, and fixture controls on the host before collecting real candidate and guest evidence in the final combined macOS UTM and Linux OrbStack cycle. Run focused tests before that final checkpoint. Preserve earlier failures and keep Windows, Linux native immediate exit, and missing baselines unqualified.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`, `s3`, `s4`, `s5`, `s6`, `s7`

S1 supplies immutable bundle and manifest admission, independently verified private Node and visible shared terminal/TUI. The qualification plan binds exact script, archive, manifest, target and runtime/tool versions and never assumes a fixture replaces real native evidence. S2 supplies exact development repo/branch/commit receipt and verified native payload; exercise both delivery modes, stale offers and no fetch/build on normal startup. S3 supplies consented live Ollama preparation, recommendation-only CLI detection and first-install-only cleanup; no new installer/dependency mechanism is needed. S4 supplies exact ready identity, authenticated IPC drain and stop/restart, owner/exit proof and trusted deadlines. Its completion override preserved failed T12; carry the unmodified macOS storage failure and incomplete Linux full matrix into one combined run. Native immediate exit is enabled only for macOS ARM64 when the qualified binding exports it. Linux refusal is a distinct safety test that does not qualify Linux immediate exit. S5 supplies ordered check/run/test hooks, durable migration receipts and same-operation retry without repeating tested stages; exercise both delivery modes and prove readiness-to-TUI after ownership releases. S6 supplies packaged VS Code terminal and selected-endpoint startup/control. S7 supplies equivalent packaged JetBrains coverage with reconnect and diagnostics across project exit. The isolated host cases passed on their recorded targets, and S7's T8 still records full-suite failures despite story completion. S8 reuses those consumers and evidence when exact candidate/target/scenario coverage matches, keeps host v2 unchanged, and leaves deferred Windows plus unavailable native baselines unqualified. S4 shipped the admitted slow profile, but its macOS T12 real-store fixture still failed on a short nested timeout with USB storage. T2 will verify the selected profile, effective deadlines and retained child propagation and raise only fixture-specific readiness/response limits for that slow UTM run. T6 will verify and record the same admission and an independently retained guest supervisor, with separate execution and cleanup budgets. S6 and S7's IDE host evidence remains useful for spotting nested test timers; normal policy and intentional negative-test clocks retain their current values. S8 T1's verifier now passed. The T2 integration and slow host smoke can verify preflight behavior before target inputs are available, but those runs cannot satisfy release or USB guest qualification. The release publisher requires exact target-native and live install/upgrade evidence; the currently published daemon-v0.2.0 asset is the legacy shell installer, not an S8 candidate ZIP or packaged IDE pair. Keep live guest and usable candidate proof as final T6 evidence after T3–T5 preparation. Preserve all prior failures and all approved timeout bounds.

**Sources:**
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S001/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S002/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S003/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t12.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/evidence/t8-jetbrains-hosts.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/LLD.md
- src/installer/native.ts:18-25
- docs/testing.md
- src/installer/operation-time-budgets.mjs:7-59
- docs/testing.md:58-85
- src/daemon/__tests__/store-failure-dispatch.test.ts:132-161
- src/installer/__tests__/jetbrains-host-installer.test.ts:170-177
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/evidence/t2-preflight.md
- src/installer/native-qualification.ts:14-23
- https://github.com/insors-ai/insrc/releases/tag/daemon-v0.2.0

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Record exact qualification evidence and target verdicts | M | approved r1 | — | unit: exact-evidence-identity-and-provenance; unit: matrix-required-row-and-status-accounting; unit: owned-cleanup-and-host-sentinel-gate | [[c1]] [[c5]] [[c7]] |
| 2 | **`t2`** Preflight isolated guests and verified candidates | M | approved r1 | `t1` | integration: qualification-preflight-rejects-conflicting-owner-or-invalid-runtime; integration: qualification-preflight-preserves-native-baseline-and-isolated-host; integration: usb-macos-slow-profile-propagates-guarded-fixture-and-supervisor-deadlines | [[c2]] [[c4]] [[c7]] [[c10]] [[c12]] [[c13]] |
| 3 | **`t3`** Prepare bundle and dev lifecycle qualification scenarios | M | approved r1 | `t2` | integration: lifecycle-exact-exit-and-target-immediate-eligibility; integration: migration-retry-and-ordered-hook-receipt; integration: bundle-and-dev-private-runtime-and-exact-upgrade; integration: live-lifecycle-restart-migration-and-dependency-faults | [[c3]] [[c5]] [[c7]] [[c10]] |
| 4 | **`t4`** Prepare packaged VS Code qualification scenarios | M | approved r1 | `t2`, `t3` | integration: shared-terminal-and-selected-endpoint; integration: vscode-packaged-terminal-startup-consent-and-tui | [[c3]] [[c6]] [[c7]] [[c8]] |
| 5 | **`t5`** Prepare packaged JetBrains qualification scenarios | M | approved r1 | `t2`, `t3` | integration: shared-terminal-and-selected-endpoint; integration: jetbrains-packaged-terminal-startup-consent-and-tui | [[c3]] [[c6]] [[c7]] [[c9]] |
| 6 | **`t6`** Run the combined macOS and Linux qualification | L | approved r1 | `t1`, `t2`, `t3`, `t4`, `t5` | smoke: macos-utm-combined-qualification-with-native-immediate-and-store-reopen; smoke: linux-orbstack-combined-qualification-with-explicit-immediate-refusal; smoke: deferred-windows-and-unavailable-native-baselines; smoke: s4-and-s7-regression-and-full-suite-evidence; smoke: macos-utm-observed-slow-profile-and-nested-deadline-headroom | [[c1]] [[c2]] [[c3]] [[c4]] [[c5]] [[c6]] [[c7]] [[c10]] [[c11]] [[c12]] [[c13]] |

### 2.1 TASK-c3d71313f34bce71-s8-t1 — Record exact qualification evidence and target verdicts

Define the private versioned qualification manifest and exact matching rules. Use one target run with independently keyed scenario records and evidence hashes. Reconcile only equivalent candidate and environment identities.

**Acceptance checks:**
- Reject mismatched source, archive, runtime, IDE, environment, or evidence digests.
- Keep failure, unavailable, deferred, and unexecuted required rows from qualifying a target.
- Preserve safe Linux immediate refusal and native immediate exit as distinct rows.

### 2.2 TASK-c3d71313f34bce71-s8-t2 — Preflight isolated guests and verified candidates

Build and validate the preflight, timing and supervision path that the final combined VM run will use. The host and owned-fixture checks exercise candidate integrity and negative admission without certifying a release or guest. T6 supplies the actual guest and release-candidate observations after the preceding tasks prepare those scenarios.

**Acceptance checks:**
- Expose a runnable retained qualification phase using the canonical coordinator. Refuse overlap with the protected host installation or an occupied endpoint and verify matching before/after host sentinels, positive actor closure and copied evidence digests in a controlled run.
- Implement exact candidate preflight for separate bundle predecessor/successor, source commit and branch, private runtime archive and versions, bootstrap/native and both IDE artifact digests. Missing, mismatched or unavailable inputs must fail admission. Verify these paths with controlled artifacts and native host probes. T6 verifies usable guest artifacts.
- Observe OS, kernel, process architecture and filesystem in the runner; keep the supplied target baseline separate from observations, reject translated or conflicting native evidence, and verify that fixture paths and evidence copies remain in the owned sandbox. Collect Java and npm versions and disk headroom. T6 proves the real guests' architecture, minimum-OS baseline and external storage.
- Exercise trusted slow-vm admission and propagation in the coordinator, real manager/worker/private npm and detached wrapper fixtures. Assert 40 minutes to build, 80 minutes per file, four hours per batch and 30 seconds to drain with one reader; reject a conflicting profile, undersized caps or insufficient enclosing headroom.
- Set positive test waits on admitted USB macOS to at least 120 seconds for LMDB child startup and replies, at least ten minutes for IDE readiness and restart, and 60 minutes per packaged scenario. Verify the real-store fixture on the host, compile the JetBrains fixture and control scenario splitting with one mode per invocation. Preserve existing normal, negative and protocol clocks and production behavior.
- Enforce the six-hour planned slow phase ceiling and at least five hours fifteen minutes headroom before native admission, with separate work and cleanup bounds. Host/synthetic timing checks prove the guard and scoped cleanup, with actual guest timings and retained supervision checked in T6.
- Tag host smoke and disposable fixture records with their actual scope. A passing preflight self-check establishes runner readiness while failing or unavailable target prerequisites still refuse the actual target phase.

### 2.3 TASK-c3d71313f34bce71-s8-t3 — Prepare bundle and dev lifecycle qualification scenarios

Map the existing installed manager/runtime tests to both delivery modes. Replay the qualification-facing cases with controlled local fixtures and surrounding tests while building; reserve the full native scenarios for the final coordinated run.

**Acceptance checks:**
- Exercise clean install, exact upgrade, verified private Node, ordinary no-build start, and real owner-bound readiness/exit.
- Observe graceful stop/restart, interrupted migration and same-operation retry with ordered receipts, plus consented Ollama and no automatic coding CLI installation.
- Keep store reopen and immediate exit native evidence explicit. Verify unsupported Linux escalation separately; no invented capability.
- Exercise bad archive/hash, corrupt or inconsistent journal, stale offer, Unicode and space-containing paths, and bound concurrent owner/launch recovery. Preserve committed hook receipts and validated prefixes after repeated retries.

### 2.4 TASK-c3d71313f34bce71-s8-t4 — Prepare packaged VS Code qualification scenarios

Reuse the packaged VS Code host fixture and add only qualification evidence plumbing where needed. Cover both delivery modes using isolated profiles before the final VM matrix.

**Acceptance checks:**
- Record the real selected package, exact endpoint, shared installer script and visible same-terminal TUI.
- Capture startup, upgrade acceptance and decline, manual lifecycle, retry and reconnect outcomes with retained failure diagnostics.
- Verify explicit upgrade consent after a plugin update, preserve the exact installed candidate on decline, and reconnect to a retained owner and diagnostics after the IDE closes while an operation remains active.

### 2.5 TASK-c3d71313f34bce71-s8-t5 — Prepare packaged JetBrains qualification scenarios

Reuse the real JetBrains host fixture and its existing packaging and diagnostics boundaries. Capture both delivery modes and project close/reopen without treating prior S7 evidence as qualification of a changed candidate.

**Acceptance checks:**
- Use the shared terminal asset and exact selected daemon for startup, controls and upgrade consent.
- Prove operation ownership and retained diagnostics across project close/reopen and capture same-terminal TUI and reconnect.
- Verify upgrade decline preserves the exact incumbent and plugin update still needs explicit consent. Use exact readiness/operation identities and retain actionable diagnostics across project reopening.

### 2.6 TASK-c3d71313f34bce71-s8-t6 — Run the combined macOS and Linux qualification

After the preceding tasks are built and their surrounding tests pass, freeze the candidate and execute one coordinated S8 qualification cycle on the two isolated VM guests. Include outstanding S4 cases, both modes, both IDEs and the end-of-story full-suite verification. Store auditable results and native coverage gaps. On macOS UTM use guest-local retained supervision independent of SSH, under the tested slow-vm profile. Execute bounded, resumable qualification phases, preserving completed rows after confirmed cleanup. This task owns actual release-candidate and USB guest execution proof. Prepare exact usable local qualification inputs with the existing publisher and native owner tooling; qualifying a target and publishing it remain separate decisions.

**Acceptance checks:**
- Run the combined macOS UTM matrix including the S4 storage-sensitive case, real store reopen, and native immediate exit. Record both the old failure and the exact current outcome.
- Run the Linux OrbStack matrix including native baseline identity, both modes and IDEs, and safe immediate refusal. Keep Linux immediate exit, missing native baselines, and Windows unqualified.
- Preserve full backend and IDE suite outcomes and confirmed cleanup. Run full suites at this end-of-story checkpoint only. Use coherent coordinator batches and retry files missing final results after confirmed cleanup.
- Validate candidate, runtime and evidence hashes, final matrix status and before/after host sentinels. A timeout, skipped native requirement, or unmatched historical run receives no pass credit.
- Journal per-target/mode/IDE phases under bounded scopes. Resume only unset rows after confirmed owned closure. Record separate prior/recheck outcomes and fail closed on incomplete native, target, or cleanup evidence.
- Use a six-hour retained supervisor ceiling for each slow native phase and reserve at least five hours fifteen minutes before admission. Native qualification allowances are two hours for build, three hours per command, five hours work, and a separate five-minute drain. Keep the coordinator limits distinct, and allow cooperative cancellation and complete diagnostic capture before the supervisor ceiling.
- Record the actual effective profile, per-scenario and per-file limits, elapsed times, storage path, and ownership/cleanup status for each macOS phase. Use evidenced temporary APFS scratch for eligible fixture work where available and identify the environment separately. Preserve every timeout and requeue unstarted rows only after positive closure.
- Keep the supervisor independent of SSH and use the six-hour ceiling per long phase, not across the whole qualification cycle. Keep one coordinated cycle with persisted state per target, mode and IDE; drain owned children and record logs before replenishing another phase's time budget.
- Before running expensive scenarios, record actual macOS UTM and Linux OrbStack OS/kernel, process and kernel architecture, physical or virtual machine provenance, actual disk/filesystem and host/guest headroom, minimum-OS baseline, Java and IDE package identity, private runtime archive/executable identity and previous actor closure. Missing or translated native prerequisites stay unavailable.
- Prove exact usable predecessor and successor bundle and dev identities, private Node/npm and both packaged IDE artifacts against the selected candidate. Keep host or synthetic fixtures and the legacy shell release separate from real candidate evidence. If the provider cannot produce an artifact that meets the native publisher rules, retain that blocker for the exact target.
- In the actual USB macOS guest, collect effective trusted profile, supervisor and nested LMDB/IDE timing and cleanup observations for the combined run. Confirm the six-hour phase ceiling, at least five hours fifteen minutes admission headroom, 40/80-minute coordinator build/file, four-hour batch and separate drain. Observe the actual manager, wrapper and selected daemon profile and preserve distinct owned cleanup and negative-protocol behavior.
- Do not substitute the legacy published install script or disposable fixture bytes for release-candidate inputs. Preserve the publication guard and record exact missing target prerequisites in the final evidence.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| exact-evidence-identity-and-provenance | `t1` |
| matrix-required-row-and-status-accounting | `t1` |
| owned-cleanup-and-host-sentinel-gate | `t1` |
| lifecycle-exact-exit-and-target-immediate-eligibility | `t3` |
| migration-retry-and-ordered-hook-receipt | `t3` |
| bundle-and-dev-private-runtime-and-exact-upgrade | `t3` |
| live-lifecycle-restart-migration-and-dependency-faults | `t3` |
| shared-terminal-and-selected-endpoint | `t4`, `t5` |
| vscode-packaged-terminal-startup-consent-and-tui | `t4` |
| jetbrains-packaged-terminal-startup-consent-and-tui | `t5` |
| macos-utm-combined-qualification-with-native-immediate-and-store-reopen | `t6` |
| linux-orbstack-combined-qualification-with-explicit-immediate-refusal | `t6` |
| deferred-windows-and-unavailable-native-baselines | `t6` |
| s4-and-s7-regression-and-full-suite-evidence | `t6` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/LLD.md:66-73`
- **[[c2]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/LLD.md:74-81`
- **[[c3]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/LLD.md:82-93`
- **[[c4]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/LLD.md:94-102`
- **[[c5]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/LLD.md:115-148`
- **[[c6]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/LLD.md:150-165`
- **[[c7]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/LLD.md:167-173`
- **[[c8]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/LLD.md:158-161`
- **[[c9]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/LLD.md:161-164`
- **[[c10]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/LLD.md:26-43`
- **[[c11]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/LLD.md:162-174`
- **[[c12]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/LLD.md:74-81`
- **[[c13]]** `analyze-bundle` `docs/testing.md:58-85`
