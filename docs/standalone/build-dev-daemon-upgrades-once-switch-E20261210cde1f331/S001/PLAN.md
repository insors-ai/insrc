<!-- insrc:artifact PLAN-cde1f331284b83a1-s1 -->

# Plan: STORY-cde1f331284b83a1-s1

## Summary

**Epic:** `build-dev-daemon-upgrades-once-switch`
**LLD run:** `wf-1796965948121-s1bkhg`
**LLD effective hash:** `153ca25733ea...`

Build and verify the dev daemon in the directory where it will run, then connect that directory to the existing launch and inspection paths. Change the stable symlink under the installer lock after confirmed graceful shutdown, and keep recovery evidence until the successor is ready and earlier actors have closed. Use focused tests while implementing and finish with sealed native upgrade checks on macOS and Linux.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: Standalone Issue-anchored bugfix.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Define owned dev version paths and receipts | M | — | — | unit: timestamp allocation and receipt binding reject occupied names, foreign roots and owner mismatch; unit: new dev inventory validates contained npm workspace links and rejects out-of-tree or ambiguous runtime files; unit: legacy dev preparation records and bundle receipts retain their established paths | [[c1]] [[c2]] [[c3]] |
| 2 | **`t2`** Resolve canonical dev versions at launch and discovery | M | — | `t1` | integration: canonical version lookup verifies binding, receipt and native runtime without source work; integration: discovery, managed launch, TUI and migrations consume the same physical candidate | [[c1]] [[c2]] [[c4]] |
| 3 | **`t3`** Build and seal dev versions in place | M | — | `t1`, `t2` | integration: dev source builds once inside its timestamped version and creates no second runtime tree; integration: native durability and probe failures preserve the incumbent and closed preparation reopens without rebuilding | [[c1]] [[c2]] [[c3]] [[c5]] |
| 4 | **`t4`** Journal symlink cutover and legacy directory conversion | M | — | `t2`, `t3` | integration: authenticated graceful shutdown and migration precede the stable alias switch; integration: real-directory adoption and link rename boundaries preserve exact prior ownership; integration: the successor commits selection only after exact instance readiness at the existing endpoint | [[c1]] [[c2]] [[c4]] [[c5]] [[c6]] |
| 5 | **`t5`** Reconcile interrupted cutovers and restore safe predecessors | M | — | `t4` | integration: interrupted dev cutover reconciles symlink and controller without a duplicate owner; integration: failed successor restores and verifies the prior daemon only when data compatibility and actor exit are proved; integration: interrupted old-layout dev and bundle operations retain their existing recovery behavior | [[c1]] [[c2]] [[c5]] [[c6]] |
| 6 | **`t6`** Retire the previous version after verified readiness | M | — | `t5` | integration: predecessor retirement waits for a ready successor and closes all earlier actors; integration: interrupted cleanup is idempotent and preserves edits, user data, shared runtime and unrelated directories; integration: fresh dev install and upgrade use the complete cutover path while first-install cleanup stays separate | [[c1]] [[c2]] [[c5]] [[c6]] |
| 7 | **`t7`** Validate the dev upgrade on native macOS and Linux | L | — | `t6` | live: macOS UTM exact dev install and upgrade complete within the slow-profile phase limits; live: Linux OrbStack exact dev install and upgrade preserve daemon and storage contracts; live: packaged VS Code and JetBrains reconnect and bundle lifecycle regressions pass on qualified native inputs; smoke: final story suite completes with recorded ownership and baseline reconciliation | [[c1]] [[c2]] [[c6]] [[c7]] |

### 2.1 TASK-cde1f331284b83a1-s1-t1 — Define owned dev version paths and receipts

Add the timestamped dev layout and its bounded path, receipt, inventory and binding contracts. Preserve the old dev and bundle schemas and keep production activation gated.

**Acceptance checks:**
- Reserve one private daemon-YYYYMMddHHmm sibling under operation ownership, recording directory identity. Reject foreign/linked paths and handle occupied minute names without reuse.
- Validate the exact release/source/version and receipt/inventory hashes. Admit only explicitly approved contained npm workspace links and reject external links, hard-link aliases, alternate runtime paths and membership changes.
- Open earlier managed dev and bundle records through their established layout. Keep recovery of old in-flight attempt records intact.

### 2.2 TASK-cde1f331284b83a1-s1-t2 — Resolve canonical dev versions at launch and discovery

Teach existing control readers, admission and inspection to resolve exact new dev versions through the binding. Keep common lifecycle and public endpoint contracts stable.

**Acceptance checks:**
- Use one canonical physical-path resolver across installer controller validation, manager and worker entrypoints, installed launcher/TUI, lifecycle admission, discovery, integrity and migration consumers.
- Before using an installed dev version, correlate release, directory identity, receipt, runtime and operation. Fail closed on binding conflict or unjournaled alias mismatch. Preserve bundle and old dev read behavior and normal no-build startup.

### 2.3 TASK-cde1f331284b83a1-s1-t3 — Build and seal dev versions in place

Use the accepted dev worker to sync and compile directly in the reserved target. Generate and verify the runtime seal in place, and complete durability checks before a candidate is admitted.

**Acceptance checks:**
- Use one Git/npm/build attempt per source, pinned Node/npm, existing native probes and closure proof. Hash and validate the files already present and generate control metadata without creating a second dependency tree.
- Complete the approved same-filesystem Darwin/Linux durability pass after build writes close. Barrier, integrity, probe or closure failure leaves the old daemon and selection intact.
- Verify preparation replay can reopen a closed, matching candidate without rebuilding. Exercise focused fixtures while the new production cutover remains gated.

### 2.4 TASK-cde1f331284b83a1-s1-t4 — Journal symlink cutover and legacy directory conversion

Implement and exercise the private cutover transaction through verified readiness. Handle absent, old managed and admitted real-directory predecessors, and keep the production switch gated until recovery and retirement are integrated.

**Acceptance checks:**
- Persist the exact prior placement and verified candidate before any live-path change. Require authenticated graceful exit and released data ownership, and consume the existing migration check/run/test handoff.
- Create or replace the stable relative daemon link as journaled, verify an admitted legacy real-directory rename and its interrupted boundaries, and preserve foreign or edited paths. Keep the verified old install addressable until commit.
- Launch the canonical successor and publish final selection only when authenticated IPC proves its expected instance, endpoint and data ownership.
- Inject interruption before and after both the admitted real-directory rename and stable-link rename. Establish the prior owner through exact on-disk and lifecycle evidence, including verified stopped states.

### 2.5 TASK-cde1f331284b83a1-s1-t5 — Reconcile interrupted cutovers and restore safe predecessors

Integrate the existing launch and migration recovery rules with the persisted symlink transaction. Exercise restarts from interrupted phases without enabling incomplete production cutovers.

**Acceptance checks:**
- Recover deterministically across pre-shutdown, lease release, legacy conversion, link rename, admission, exact readiness, commit and cleanup. Give pending transitions a busy/blocked read state and never launch two data owners.
- Restore and restart the prior version only when successor closure and prior data compatibility are proved. Otherwise retain both directories and the diagnosable operation for explicit recovery.
- Replay old-format interrupted upgrades through their existing paths. Keep the launch operation gated until exact identity, data ownership, old-data compatibility and safe recovery are all verified.

### 2.6 TASK-cde1f331284b83a1-s1-t6 — Retire the previous version after verified readiness

Persist and execute bounded predecessor retirement. Enable the complete production dev path only after safe rollback and post-ready retirement are integrated.

**Acceptance checks:**
- Authorize retirement only after committed successor selection, exact authenticated readiness and closure of predecessor and earlier control/TUI actors.
- Use the operation’s recorded clean owned prior path and identity. Retain edited, foreign or still-open paths. Preserve shared runtime, user data and lifecycle evidence, and keep ordinary startup available if retirement is pending.
- Reconcile interrupted retirement idempotently. Keep first-install retry cleanup separate. Exercise the normal fresh-install and upgrade entry points with the completed transaction.

### 2.7 TASK-cde1f331284b83a1-s1-t7 — Validate the dev upgrade on native macOS and Linux

Qualify the complete implementation against the repeated USB-backed macOS failure. Collect exact guest evidence and run the final test sweep after all implementation tasks.

**Acceptance checks:**
- Freeze one source revision and qualify matching sealed target-native inputs on isolated macOS UTM and Linux OrbStack homes under the approved slow profile. Verify actual dev install and upgrade, canonical build paths, ready identities, the absence of a second runtime tree, and appropriately scoped retirement.
- Record source, npm and build, sealing, shutdown, symlink switch, readiness and cleanup timings, free space, native durability proof and actor closure. Preserve the earlier Mac timeout as a separate failure. Require the revised macOS dev install and upgrade to finish within the existing phase limits.
- Verify both packaged IDEs against native published-equivalent archives bound to the sealed source. Exercise unchanged bundle lifecycle behavior and the ordinary gateway. Run the final suite only after all implementation tasks and preserve reproduced baseline failures separately.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| dev resolver rejects foreign aliases and accepts old receipts and contained workspace links | `t1`, `t2` |
| real directory conversion and minute collisions preserve existing code and state | `t1`, `t4` |
| dev build runs once in timestamped target and creates no second runtime tree | `t3`, `t7` |
| dev upgrade switches after exact graceful shutdown and retires only after exact readiness and actor closure | `t4`, `t6`, `t7` |
| interrupted dev cutover reconciles link and controller without duplicate owners | `t4`, `t5` |
| failed successor restores eligible predecessor and blocks rollback when data is incompatible | `t5` |
| dev durability failure leaves incumbent running and keeps bundle guarantees | `t1`, `t3`, `t5` |
| macOS UTM and Linux OrbStack dev install and upgrade run the built directory and compare phase timings | `t7` |
| packaged IDE gateway and bundle lifecycle regressions pass with the unchanged endpoint | `t2`, `t7` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/standalone/build-dev-daemon-upgrades-once-switch-E20261210cde1f331/S001/LLD.md:11`
- **[[c2]]** `prior-artifact` `docs/standalone/build-dev-daemon-upgrades-once-switch-E20261210cde1f331/S001/LLD.md:128`
- **[[c3]]** `prior-artifact` `docs/standalone/build-dev-daemon-upgrades-once-switch-E20261210cde1f331/S001/LLD.md:35`
- **[[c4]]** `prior-artifact` `docs/standalone/build-dev-daemon-upgrades-once-switch-E20261210cde1f331/S001/LLD.md:77`
- **[[c5]]** `prior-artifact` `docs/standalone/build-dev-daemon-upgrades-once-switch-E20261210cde1f331/S001/LLD.md:177`
- **[[c6]]** `prior-artifact` `docs/standalone/build-dev-daemon-upgrades-once-switch-E20261210cde1f331/S001/LLD.md:244`
- **[[c7]]** `prior-artifact` `docs/standalone/build-dev-daemon-upgrades-once-switch-E20261210cde1f331/S001/LLD.md:219`
