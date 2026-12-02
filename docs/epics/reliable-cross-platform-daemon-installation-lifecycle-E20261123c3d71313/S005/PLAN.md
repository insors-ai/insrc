<!-- insrc:artifact PLAN-c3d71313f34bce71-s5 -->

# Plan: STORY-c3d71313f34bce71-s5

## Summary

**Epic:** `reliable-cross-platform-daemon-installation-lifecycle`
**LLD run:** `wf-1796146345227-6odycy`
**LLD effective hash:** `ca69fcdcd2b0...`

Build the ordered upgrade runner and its journal around the existing candidate and lifecycle contracts, then wire the installed manager for validated cutover, explicit retry and later cold start in both delivery modes. Run only surrounding tests after each task. After all tasks, run the full host suite and request one story approval. Keep the failed S4 macOS VM result for the combined macOS epic pass, and defer Windows platform qualification.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`, `s3`, `s4`

No prior BUILD is marked approved in this checkout, but its actual implementation and recorded build evidence exist. S1 supplies immutable exact manifest/inventory and manager coordination with a separate private runtime and operation-scoped verification. S2 supplies the same candidate through accepted exact dev provenance and source ancestry. S3 performs consented dependency handling and its cleanup applies solely to interrupted early first install. S4 already implements preapplication admission, exclusive lease, wrapper-observed receipt and two-stage activation. Source inspection found first install also enters migration today, runner availability is checked only after disruption, current admission can be replaced before future starts need original journal proof, positively pre-spawn migration failures lack a recovery record, and installed predecessor control may lack the migration peer. These are concrete integration constraints, not platform qualification. Implement the private runner and journal using these existing seams, require preflight before quiescing, separate first install from upgrade and carry protected completion evidence into installed start. S1's action-specific stop admission remains in ISSUE-73886d308520c2b9. S4 T12 remains failed with its full macOS run deferred to combined epic qualification.

**Sources:**
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S001/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S002/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S003/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/BUILD.md
- docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t12.md
- src/installer/manager.ts
- src/installer/production-peers.ts
- src/installer/manager-entry.ts

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Define and persist the private migration journal | M | — | — | unit: Migration journal rejects malformed or mismatched operation, module and session evidence; unit: Atomic journal replacement preserves the validated prefix and run-started marker | [[c1]] [[c2]] [[c9]] |
| 2 | **`t2`** Run ordered hooks inside the admitted candidate | M | — | `t1` | unit: Ordered hooks skip clean checks, record before mutation and stop at the first failed stage; unit: An interrupted run still requires a passing test when retry says not needed; integration: Managed migration dispatch requires exact admission and lease and closes only hook resources | [[c1]] [[c2]] [[c6]] [[c9]] |
| 3 | **`t3`** Preflight the shared runner and managed predecessor | M | — | `t2` | integration: Bundle and dev inventory the same migration runner and use the private Node runtime; integration: Preflight rejects an unsupported predecessor or missing runner before shutdown | [[c1]] [[c3]] [[c4]] [[c10]] |
| 4 | **`t4`** Implement the migration peer and bounded evidence reads | M | — | `t1`, `t2` | unit: Migration peer bounds evidence reads and preserves the recorded failing hook and stage; integration: Migration peer rejects stale journal, missing actual exit and held ownership | [[c1]] [[c2]] [[c5]] [[c6]] |
| 5 | **`t5`** Integrate fresh install and validated upgrade cutover | M | — | `t3`, `t4` | integration: First install runs no upgrade hooks and no-applicable upgrades record a validated no-op; integration: Validated original migration evidence is committed before exact activation | [[c1]] [[c2]] [[c3]] [[c4]] [[c5]] [[c6]] |
| 6 | **`t6`** Reconcile explicit retry and later starts | M | — | `t5` | integration: Manager death and activation admission replacement retain original validated journal and receipt; integration: Retry distinguishes exact pre-spawn failure from uncertain launch and never repeats a validated prefix; integration: A new cold start verifies the retained upgrade proof without invoking hooks | [[c1]] [[c2]] [[c5]] [[c6]] [[c7]] [[c8]] |
| 7 | **`t7`** Wire production peers and prove both installed upgrade paths | M | — | `t6` | integration: Installed bundle predecessor upgrades and explicitly retries with representative state; integration: Installed dev predecessor upgrades and explicitly retries with representative state; smoke: Fresh installed terminal completes readiness and launches the TUI after lock release | [[c1]] [[c3]] [[c4]] [[c5]] [[c6]] [[c7]] [[c8]] [[c11]] |

### 2.1 TASK-c3d71313f34bce71-s5-t1 — Define and persist the private migration journal

Add strict, bounded readers and protected atomic writer for the exact operation/session journal and retained completion reference. Reuse protected installation paths and storage primitives. Verify single-writer roles and bind the journal to ordered manifest index, module digest, predecessor and immutable candidate. The candidate writer must hold S4's data lease.

**Acceptance checks:**
- Reject malformed, mismatched, reordered, duplicated, stale-session, unsafe-path and truncated records.
- An interrupted atomic write publishes either the old or the new complete record.
- Retain run-started and passed-prefix evidence across retries without allowing a stale actor to replace it.

### 2.2 TASK-c3d71313f34bce71-s5-t2 — Run ordered hooks inside the admitted candidate

Implement and verify the inventoried runUpgradeHooks export. Use the existing managed boot dispatch, exact private runtime and retained S4 data lease. Resolve only digest-verified candidate modules. Execute ordered check, run and test and close hook-owned resources before natural exit. Persist bounded stage diagnostics and leave a hung actor uncertain.

**Acceptance checks:**
- Skip clean not-needed hooks, enforce run-started-before-run, require test after possible mutation and never call a later hook after failure.
- A retry check returning not-needed still tests a possibly executed run. Validated prefix is retained.
- An admitted process runs only hook resources and honors the close barrier. Ordinary or forged admission opens no hook stores.

### 2.3 TASK-c3d71313f34bce71-s5-t3 — Preflight the shared runner and managed predecessor

Ensure the installed runner and published hook modules are inventoried and digest-verified in both bundle and dev candidates under separately verified Node. Reuse each adapter's existing exact offer and predecessor validation. Require a compatible installed lifecycle, manager and retry path before quiescing. Preflight uses bounded verified metadata, inventory and exact entry bytes without importing candidate hook code.

**Acceptance checks:**
- Both publishers prepare the same runner contract with exact ordered metadata and private runtime reference.
- Missing runner, tampered module, unsupported legacy controller, wrong source ancestry or incapable predecessor is rejected before shutdown or data mutation.
- No fresh runtime/Ollama embedding or extra full payload rehash is introduced.
- A verified preflight imports no candidate hook code and reports a failed capability check before quiescing.

### 2.4 TASK-c3d71313f34bce71-s5-t4 — Implement the migration peer and bounded evidence reads

Implement the production MigrationPort operations for waiting, reconciled journal reads, retry eligibility and installed verification. Keep store access and hook execution in the admitted child. Reuse established time-budget policy and existing exact S4 exit and ownership probes. Treat journal/progress separately from actual-exit proof.

**Acceptance checks:**
- Bound reads and waits, report the recorded hook/stage on failure and report uncertainty if the actor may still be live.
- Reject stale or corrupt proof. A journal, exit code or unlocked lease alone is insufficient.
- Retry eligibility leaves data decisions to the hook runner, preserves pending validation and never runs hook logic in the manager.

### 2.5 TASK-c3d71313f34bce71-s5-t5 — Integrate fresh install and validated upgrade cutover

Apply preflight before incumbent shutdown, then integrate the separate fresh-install outcome and explicit no-op upgrade outcome into the manager. Require exact S4 exit and released ownership plus validated ordered journal before publishing protected completion for normal activation. Preserve original consent, startup and TUI handoff.

**Acceptance checks:**
- Fresh install proves the home never started and calls zero upgrade hooks even with a nonempty manifest.
- No-applicable and empty upgrade sequences create explicit validated no-migration outcomes.
- Blocked cases cannot activate, and successful attempts retain original release/operation proof before replacing the migration admission.

### 2.6 TASK-c3d71313f34bce71-s5-t6 — Reconcile explicit retry and later starts

Integrate protected pre-spawn proof for positively rejected migration launch, exact validation after manager loss, and read-back of retained completion across activation-admission replacement and later cold start. Keep upgrade retry bound to the original intent and candidate. Keep S3 initial-install preparation cleanup separate and preserve normal stop ownership.

**Acceptance checks:**
- An ambiguous spawn, held/unknown ownership, missing exit receipt, failed resource closure or damaged retained proof stays blocked.
- With verified exact prior exit and released ownership, explicit retry retains the validated prefix and pending test and never selects another release.
- Successful migration followed by stop and a new operation can verify original completion without invoking hooks. A documented no-spawn proof permits retry only for the exact admission.
- Recover from interruption after journal/receipt but before completion publication, after completion publication but before activation admission and after activation launch. Never replay validated hooks.

### 2.7 TASK-c3d71313f34bce71-s5-t7 — Wire production peers and prove both installed upgrade paths

Compose the migration peer in production peers and exercise the installed manager/launcher with representative populated managed bundle and dev predecessors in isolated homes. Prove initiating upgrade, retained state, explicit retry, cutover, and subsequent cold start. Use the real installed control path and S4 process, receipt and lease boundaries.

**Acceptance checks:**
- Both delivery modes exercise the same runner with exact private runtime and hook-owned data changes and validation.
- An installed predecessor control can explicitly retry the original operation. A fresh install still hands off to the TUI after readiness and lock release.
- Run focused installed-path and neighboring regression tests. Record native macOS and Windows qualification separately from the isolated host evidence.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| skip/needed/exception/false-test paths | `t2`, `t4` |
| same-candidate retry | `t2`, `t6`, `t7` |
| no graph or implicit rollback policy | `t2`, `t6` |
| crash before/after run-started/run/test/commit | `t1`, `t2`, `t6` |
| not-needed after partial run still tests | `t2`, `t6` |
| normal boot blocked | `t5`, `t6` |
| later hooks never execute after failure | `t2` |
| First upgrade admits migration-only boot, while ordinary startup and forged/stale admission fail. | `t2`, `t5` |
| Manager self-exit before/after run-started/run/test/final journal; surviving candidate finish, held/unknown lease and missing-exit cases; no duplicate run or stale controller write. | `t4`, `t6` |
| Manager exits during hook run/test; candidate finishes; wrapper receipt plus journal permits exact recovery. Zero-exit without validated tests never activates. | `t4`, `t5`, `t6` |
| Fresh install with populated migration manifest invokes zero hooks. Candidate runner missing or incompatible is rejected before incumbent shutdown. Successful migration survives activation admission replacement, manager interruption and subsequent cold start. | `t3`, `t5`, `t6` |
| Known pre-spawn migration failure recovers only with exact proof. Distinguish uncertain launch, missing receipt, store close failure and corrupt retained validation. Exercise real installed manager composition in both bundle and dev flows. | `t4`, `t6`, `t7` |
| no concurrent old/candidate stores | `t2`, `t5`, `t7` |
| hook-owned migration recovery | `t2`, `t6`, `t7` |
| startup only after validated completion | `t5`, `t6`, `t7` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/LLD.md:27`
- **[[c2]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/LLD.md:153`
- **[[c3]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/LLD.md:172`
- **[[c4]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/LLD.md:188`
- **[[c5]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/LLD.md:162`
- **[[c6]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/LLD.md:143`
- **[[c7]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/LLD.md:199`
- **[[c8]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/LLD.md:239`
- **[[c9]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/LLD.md:59`
- **[[c10]]** `analyze-bundle` `src/installer/lifecycle-peer.ts:305`
- **[[c11]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/LLD.md:248`
