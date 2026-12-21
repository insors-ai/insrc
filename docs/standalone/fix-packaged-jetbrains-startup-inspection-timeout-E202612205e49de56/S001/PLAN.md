<!-- insrc:artifact PLAN-5e49de56a1b71e1f-s1 -->

# Plan: STORY-5e49de56a1b71e1f-s1

## Summary

**Epic:** `fix-packaged-jetbrains-startup-inspection-timeout`
**LLD run:** `wf-1797827987694-7xfthv`
**LLD effective hash:** `31f663feaff7...`

Optimize published POSIX runtime reads while keeping complete verification and cleanup proof. Run focused runtime, packaged discovery and JetBrains regressions before staging the isolated macOS candidate. Qualify the packaged upgrade within the existing deadlines using a predecessor installed from the same sealed package and source commit as the failed run.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: The approved ISSUE and LLD are standalone.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Bound published runtime file verification | M | approved r1 | — | unit: Published runtime verification bounds file reads and checks all pinned entries; unit: Verification closes every admitted reader on corruption or cancellation and preserves uncertain closure | [[c1]] [[c2]] [[c6]] [[c7]] |
| 2 | **`t2`** Validate packaged discovery and the JetBrains deadline | M | approved r1 | `t1` | integration: Canonical POSIX installer discovery preserves exact bundle and dev readiness and rejects invalid owner evidence; integration: Runtime publication preserves durable protection, offline reuse and close uncertainty; smoke: JetBrains upgrade discovery preserves the shared deadline, exact selection and terminal admission | [[c1]] [[c2]] [[c3]] [[c8]] |
| 3 | **`t3`** Qualify packaged JetBrains dev upgrade on macOS UTM | M | approved r1 | `t2` | smoke: macOS UTM packaged JetBrains dev install and upgrade after runtime verification change | [[c3]] [[c4]] [[c5]] [[c9]] |

### 2.1 TASK-5e49de56a1b71e1f-s1-t1 — Bound published runtime file verification

Implement the approved bounded POSIX read schedule in verifyRuntimeEntry and cover the membership, cancellation and close behavior in the existing owned runtime fixtures.

**Acceptance checks:**
- Use at most four regular-file verifications per published POSIX runtime walk. Preserve directory membership, ancestry and closing rechecks, and the current serial behavior in the other protection lanes and on Windows.
- Verify all pinned entries with the existing file identity, mode, ownership, length and digest checks. Preserve npm and headers checks and return only after owned reads and handles have settled.
- Stop admissions on failure or abort, drain all admitted reads, and preserve resource-close-uncertain when present. Use deterministic barriers to test overlap, the cap, cancellation and error paths.

### 2.2 TASK-5e49de56a1b71e1f-s1-t2 — Validate packaged discovery and the JetBrains deadline

Run the focused runtime publication, canonical POSIX inspection and JetBrains installer regression tests. Confirm that the packaged command and installed manager still perform their independent verification and publish the same readiness and cancellation contracts.

**Acceptance checks:**
- Exercise the existing runtime-install durability, offline reuse and verifier close-uncertainty tests against the new read scheduling.
- Verify exact managed bundle and timestamped dev discovery, malformed or cancelled I/O, and the exact owner or drain proof in the canonical POSIX fixtures.
- Run the focused JetBrains discovery, terminal and upgrade tests and build the graphical host driver. Confirm the existing 15-second subprocess and single 30-second discovery windows remain in force.
- Retain commands, dispositions and actor closure for focused checks. Leave the host results attributable to the current implementation.
- Retain Gradle/JUnit output and the host driver build as separately observed evidence.

### 2.3 TASK-5e49de56a1b71e1f-s1-t3 — Qualify packaged JetBrains dev upgrade on macOS UTM

Qualify a sealed successor built from the fix on the USB-backed macOS UTM guest. The predecessor may be freshly installed from the same sealed JetBrains 0.5.2 package and exact source commit used in the failed run. Admit the fresh installation by its own verified release, timestamped directory, control inventory and live instance.

**Acceptance checks:**
- Verify the predecessor package SHA-256 6d9ecf994b7811fefc51952b37e9f738fca4182be3f046a45204b663a083ef11 and source commit 0cb2cc7c3f44be880b68a91b0f6198c50c23bbc1. Record the exact successor source and package, pinned runtime, available storage and both VM states. Use the existing approved slow-VM qualification profile and keep OrbStack stopped.
- Record comparable packaged startup and warm inspection timings with context for the mixed-version controller. Verify that packaged inspection fits the existing 15-second subprocess wait, and that the exact successor offer and native terminal are reached within the existing 30-second discovery deadline.
- Verify terminal consent and TUI in the original native terminals. Observe the exact predecessor through the ordinary gateway and correlate its verified live instance to the graceful exit receipt. Verify a distinct ready successor through the ordinary gateway, its graceful exit receipt, and owned-actor and transport closure.
- Record the newly verified release, directory and native build identities when using a fresh predecessor. Retain failed evidence and the separately sealed native run reports. Withhold qualification when a required check fails.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| Published runtime verification bounds file reads and checks all pinned entries | `t1` |
| Verification closes every admitted reader on corruption or cancellation and preserves uncertain closure | `t1` |
| Canonical POSIX installer discovery preserves exact bundle and dev readiness and rejects invalid owner evidence | `t2` |
| JetBrains upgrade discovery preserves the shared deadline, exact selection and terminal admission | `t2` |
| macOS UTM packaged JetBrains dev install and upgrade after runtime verification change | `t3` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/standalone/fix-packaged-jetbrains-startup-inspection-timeout-E202612205e49de56/S001/LLD.md#3-contract-details`
- **[[c2]]** `prior-artifact` `docs/standalone/fix-packaged-jetbrains-startup-inspection-timeout-E202612205e49de56/S001/LLD.md#4-error-paths`
- **[[c3]]** `prior-artifact` `docs/standalone/fix-packaged-jetbrains-startup-inspection-timeout-E202612205e49de56/S001/LLD.md#5-test-strategy`
- **[[c4]]** `prior-artifact` `docs/standalone/fix-packaged-jetbrains-startup-inspection-timeout-E202612205e49de56/S001/LLD.md#6-migration`
- **[[c5]]** `prior-artifact` `docs/standalone/fix-packaged-jetbrains-startup-inspection-timeout-E202612205e49de56/S001/LLD.md#7-alternatives-considered`
- **[[c6]]** `analyze-bundle` `src/installer/runtime-store.ts:82-142`
- **[[c7]]** `analyze-bundle` `src/installer/__tests__/runtime-store.test.ts:81`
- **[[c8]]** `analyze-bundle` `src/installer/__tests__/canonical-installer-discovery.test.ts:132`
- **[[c9]]** `prior-artifact` `docs/standalone/unblock-packaged-jetbrains-upgrade-discovery-macos-E20261220828c56c9/S001/evidence/macos-jetbrains-rerun.md`
