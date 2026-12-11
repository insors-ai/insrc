<!-- insrc:artifact LLD-cde1f331284b83a1-s1 -->

# LLD: STORY-cde1f331284b83a1-s1 — Build dev daemon upgrades once and switch the active symlink

## Summary

**Epic:** `build-dev-daemon-upgrades-once-switch`
**HLD base run:** `wf-1796965948121-s1bkhg`
**HLD effective hash:** `153ca25733ea...`

Build dev releases in private timestamped directories and run the verified build in place. Switch the stable daemon symlink only after confirmed graceful shutdown. Verify the new instance before retiring the previous owned version, and reconcile interrupted switches through the installer journal.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Diagrams](#5-diagrams)
6. [Error paths](#6-error-paths)
7. [Test strategy](#7-test-strategy)
8. [Migration](#8-migration)
9. [Alternatives considered](#9-alternatives-considered)
10. [References](#10-references)

## 1. Epic impact analysis

**Does not apply**: Standalone approved bugfix.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `devPreparationPaths`

```typescript
devPreparationPaths(operationId: string, attemptId: string, versionName?: string): DevPreparationPaths
```

**Parameters:**
- `operationId: string` — Owning installer operation.
- `attemptId: string` — Exact preparation attempt.
- `versionName: string` _(optional)_ — Recorded timestamp name for the new dev layout.

**Returns:** `DevPreparationPaths` — Validated private build and evidence locations.

**Errors:**
- `path-invalid` when Version name is invalid, aliases another path, or escapes the selected home.

**Preconditions:**
- Allocate and persist one private sibling under the installer operation lock before launching a worker.

**Postconditions:**
- New attempts compile in the directory they will run from. Legacy in-flight attempts keep their original paths through reconciliation.

### 3.2 `createDevPreparationWork`

```typescript
createDevPreparationWork(location: InstallationLocation, input: DevPreparationRecord, options: DevPreparationOptions): DevWorkerWork
```

**Parameters:**
- `location: InstallationLocation` — Owns source, data root, endpoint, and version directories.
- `input: DevPreparationRecord` — Accepted offer and durable worker admission.
- `options: DevPreparationOptions` — Existing predecessor and verified toolchain options.

**Returns:** `DevWorkerWork` — Owned preparation work returning exact inventory and closure evidence.

**Errors:**
- `source-build-failed` when Git, npm, build, closure, durability, or target-native probe fails.
- `candidate-conflict` when Runtime membership or directory identity differs.

**Preconditions:**
- Accepted source and verified runtime are bound to the attempt.

**Postconditions:**
- Run Git, npm and the build once in the version directory. Generate small controls and metadata in place, verify the actual files, and record closure before making the version resolvable.

### 3.3 `resolveInstalledControl`

```typescript
resolveInstalledControl(location: InstallationLocation, releaseId: string, target: Target, options?: InstalledControlOptions): Promise<InstalledControl>
```

**Parameters:**
- `location: InstallationLocation` — Canonical installation being read.
- `releaseId: string` — Exact source-derived dev or existing bundle release ID.
- `target: Target` — Expected native platform identity.
- `options: InstalledControlOptions` _(optional)_ — Existing cancellation and integrity scope.

**Returns:** `Promise<InstalledControl>` — Canonical physical candidate, verified control, and private runtime.

**Errors:**
- `candidate-conflict` when Missing, ambiguous, foreign, linked, or inconsistent release binding or receipt.

**Preconditions:**
- Validated private home and release ID.

**Postconditions:**
- Use one private release binding for new dev versions. Preserve the existing reader for earlier dev and bundle receipts. Ordinary lifecycle admission cross-checks the stable link against selection and pending operation.

### 3.4 `readInstalledLaunch`

```typescript
readInstalledLaunch(entry: string, entryRole: 'daemon' | 'wrapper'): Promise<InstalledLaunch>
```

**Parameters:**
- `entry: string` — Canonical path of the actual executable script.
- `entryRole: 'daemon' | 'wrapper'` — Select the admitted entrypoint.

**Returns:** `Promise<InstalledLaunch>` — Verified launch bound to the physical candidate and verified private runtime.

**Errors:**
- `candidate-conflict` when Entry resolves outside the exact admitted candidate, or an alias conflicts with the intended activation.

**Preconditions:**
- Existing private admission and runtime/data ownership contracts apply.

**Postconditions:**
- The wrapper, daemon, and migration process execute through the canonical version path. The stable symlink is not accepted as launch authority.

## 4. Data model changes

### 4.1 `DevPreparationRecord` — field-add

Preserve v1 read/recovery. The new schema records a validated timestamp leaf and its created directory identity in the same operation and attempt binding. `daemon-YYYYMMddHHmm` is a UTC minute. Allocate exclusively under the operator lock. On a same-minute collision wait only within the admitted preparation budget, or return a retryable collision before shutdown. Never recycle an existing name based on its timestamp.

**Call sites:**
- `src/installer/dev.ts:158`
- `src/installer/dev-worker.ts:103`
- `src/installer/dev-delivery.ts:96`

### 4.2 `DevReleaseReceipt and runtime inventory` — invariant-change

A new dev receipt binds one accepted source and version leaf to one canonical directory and one inventory. Build output, complete reachable dependency resolver roots, native bindings, generated controls and any in-root workspace targets are inventoried at their original paths. Dependency directories include the files Node can actually resolve. Retain source and private build evidence in the same version or its existing journal, with explicit non-runtime boundaries and unchanged source fingerprint evidence. A version may include npm workspace links only when explicitly inventoried with their exact relative in-version target and checked against an approved workspace from the lockfile. Detect link cycles, escapes, alternate module-resolution roots, unexpected runnable paths, tampering and hard-link aliases. Bundle and old dev receipts keep their format and strict no-link rules. Apply durability before the prepared binding, without rewriting payload data. On Darwin sync candidate files and directories with the native filesystem call, then issue a full flush on an owned file on the same filesystem. On Linux use an admitted filesystem-scoped barrier after writes close. Reject failed, unsupported, or uncertain barriers before stopping the incumbent. Exercise the intended native barriers on both target guests before enabling them.

**Call sites:**
- `src/installer/dev-payload.ts:183`
- `src/installer/dev-git.ts:106`
- `src/installer/candidate-integrity.ts:64`
- `src/installer/installed-receipt.ts:56`

### 4.3 `Private dev release binding` — new

Under the private controller root, one release ID maps to at most one owned timestamp version and its directory identity plus receipt and inventory digests. The v3 receipt binds the same release ID and leaf in the opposite direction. A prepared candidate can be opened by this mapping before activation. An absent binding permits the old-format lookup. A present conflicting binding, conflicting legacy publication, or dangling target fails closed. No public controller fields change.

**Call sites:**
- `src/installer/controller-store.ts:188`
- `src/installer/installed-receipt.ts:56`
- `src/installer/managed-launch.ts:59`
- `src/installer/manager.ts:243`
- `src/installer/migration-journal.ts:72`
- `src/installer/migration-port.ts:53`
- `src/installer/installed-launcher.ts:60`

### 4.4 `Dev cutover checkpoint and daemon symlink` — new

Exactly one stable `daemon` link may reference the selected dev version under one installation. The manager owns an operation-scoped durable checkpoint binding the expected previous link or admitted real directory, its ownership proof, the successor version/release identity, and progress through stop, link switch, activation, and retirement. Persist intent before changes. After verified graceful shutdown and any admitted migration, replace the link with a same-directory rename and flush its parent before admitted activation. Complete controller selection only after successor IPC readiness proves the expected instance and data ownership. During transition, status projects the current operation and declines normal start, update, and cleanup on a placement mismatch. Restore the previous placement and restart only when the successor's closure is established and the predecessor can safely use the current data. A successful switch can authorize eventual retirement, subject to predecessor process and control actor closure.

**Call sites:**
- `src/installer/controller-store.ts:188`
- `src/installer/manager.ts:243`
- `src/installer/daemon-data-lease.ts:34`
- `src/installer/managed-launch.ts:59`
- `src/installer/__tests__/migration-cutover.test.ts`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Error paths

**Error cases**

- **Source, build, durability or candidate verification fails** (recoverable)
  - Detection: Owned stage exit, invalid closure or inventory, native barrier error, or failed runtime probe.
  - Response: Record the failed preparation. Keep the incumbent, link and daemon running. Only the existing explicitly admitted cleanup/retry path may reclaim an owned failed first install.
  - User impact: The current install remains available.
- **Cutover sees a changed, foreign, or dangling path** (recoverable)
  - Detection: Recheck canonical root, link target, directory identity, receipt binding and controller revision beneath the operation lock.
  - Response: Block start, switch, and deletion. Preserve entries and report the specific identity mismatch.
  - User impact: The user gets a precise recovery reason and no foreign files are removed.
- **Graceful exit or actor closure cannot be proved** (recoverable)
  - Detection: The exact predecessor exit receipt, socket and data-lease release fail to reconcile, or recorded owner is unavailable.
  - Response: Keep the link and all directories. Recover only through the existing qualified owner and shutdown evidence.
  - User impact: The updater never starts a competing daemon.
- **Interrupted switch or successor startup failure** (recoverable)
  - Detection: The persisted transition, actual link, exact ready or exit receipt, and durable migration evidence establish the last completed action.
  - Response: When the successor has positively closed and old data compatibility is established, restore the previous link or original directory and restart the prior release through a fresh authenticated admission. If the new exact instance is already ready, finish forward. Preserve both versions and block when ownership or database compatibility is uncertain.
  - User impact: The previous daemon returns when safe. A blocked operation retains actionable recovery evidence.
- **Retirement interrupted or previous files changed** (recoverable)
  - Detection: Verify the successor selection and exact ready proof, both owner closures, previous directory identity and cleanliness, and writable scope of the finite retirement record.
  - Response: Retry only the recorded directory under the owner lock. A conflicting entry or foreign edits are retained. Stop on an uncertain path and report pending cleanup independently of activation.
  - User impact: A ready successor stays usable even when cleanup needs attention.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| An admitted legacy daemon uses a real directory at the stable path. | Keep the original during preparation. After proven graceful closure, record its identity and move it by same-device rename to a reserved rollback path, then install the symlink. Reconcile the two rename boundaries. On failure restore the original name when safe. Admit only a qualified legacy handoff or proven stopped owner, and preserve unknown or edited directories. |
| Old managed dev release still uses releases/<id> and a separate checkout. | Open and retain the old layout during preparation and any rollback. The first successful new-layout upgrade creates the alias. Remove only recorded clean installer-owned prior code trees after exact readiness and actor closure. Keep user data, shared runtime, receipts and edited sources. |
| Same UTC minute, backward clock, or an upgrade resolves to the selected source commit. | Exclusive allocation never reuses an occupied name. A collision waits within the current budget or reports a retryable conflict before shutdown. An already verified selected release needs no rebuild, switch, or cleanup. |
| First installation has no prior code or running daemon. | Create the alias after preparation and persist the absent-predecessor case. Failure never reports readiness and keeps the existing explicit install cleanup and retry rules. |
| Upgrade has a data-writing migration or a successor which may have mutated persistent data. | Use the established migration journal, check/run/test and retry behavior. A compatibility proof is required to launch the old binary. Unknown compatibility leaves explicit recovery with both versions retained. |

**Invariants to preserve**

- The current selection and ownership are validated before changing any live path. Quiescence uses the authenticated existing graceful IPC and positive completion. [[c2]]
- One daemon data lease owner at a time. Lifecycle readiness identifies the exact candidate, expected endpoint and instance. Ordinary startup opens verified control from existing receipt and never syncs or compiles source. [[c2]]
- Dev source offer, accepted Git commit, private Node/npm, native control, manifest and runtime inventory remain correlated. Existing bundle receipts and publication controls keep their present behavior. [[c1]]
- Existing migration validation and recovery remain authoritative for application data. Successful predecessor retirement is separate from interrupt cleanup and never deletes unrelated mutable state. [[c3]]

## 7. Test strategy

**Test framework:** `Existing TypeScript Node test fixtures with the owned test coordinator, exact native guest supervisor, and packaged IDE drivers.`

**Test levels**

- **contract** — Verify private new-format bindings, exact runtime membership, and dual-format compatibility.
  - Subjects: `dev resolver rejects foreign aliases and accepts old receipts and contained workspace links`, `real directory conversion and minute collisions preserve existing code and state`
  - Fixtures: `Owned directories, regular and linked paths, locked timestamp reuse cases, and verified legacy dev receipts.`
- **integration** — Verify preparation and cutover ordering plus safe restart and retirement.
  - Subjects: `dev build runs once in timestamped target and creates no second runtime tree`, `dev upgrade switches after exact graceful shutdown and retires only after exact readiness and actor closure`, `interrupted dev cutover reconciles link and controller without duplicate owners`, `failed successor restores eligible predecessor and blocks rollback when data is incompatible`, `dev durability failure leaves incumbent running and keeps bundle guarantees`
  - Fixtures: `Pinned source fixture and private Node/npm, existing lifecycle peer fixtures, injected persistence faults before/after link switch, controller commit, readiness and retirement, process cleanup and migration evidence.`
- **live** — Verify both target storage/lifecycle paths and the real packaged adapters.
  - Subjects: `macOS UTM and Linux OrbStack dev install and upgrade run the built directory and compare phase timings`, `packaged IDE gateway and bundle lifecycle regressions pass with the unchanged endpoint`
  - Fixtures: `USB-backed UTM and OrbStack with the authenticated slow profile, exact source commits and artifacts, native expected ready identity, positive actor closure and before/after sentinel. Record clone, npm, compile, sync, shutdown, switch, readiness and cleanup timing.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `dev build runs once in timestamped target and creates no second runtime tree`, `macOS UTM and Linux OrbStack dev install and upgrade run the built directory and compare phase timings` |
| `ac2` | `dev upgrade switches after exact graceful shutdown and retires only after exact readiness and actor closure`, `packaged IDE gateway and bundle lifecycle regressions pass with the unchanged endpoint` |
| `ac3` | `interrupted dev cutover reconciles link and controller without duplicate owners`, `failed successor restores eligible predecessor and blocks rollback when data is incompatible`, `dev durability failure leaves incumbent running and keeps bundle guarantees` |
| `ac4` | `dev resolver rejects foreign aliases and accepts old receipts and contained workspace links`, `real directory conversion and minute collisions preserve existing code and state`, `packaged IDE gateway and bundle lifecycle regressions pass with the unchanged endpoint` |

## 8. Migration

**State before:** The s1 dev preparation and installed-control bundles show a retained checkout plus a second installed release under `releases/<id>`. Some older source deployments also have a real directory at `~/.insrc/daemon`. The current managed reader expects release receipts in its original layout.

**State after:** One current dev version directory holds the built tree and its proof. `~/.insrc/daemon` is a relative alias to that directory. The incumbent code path is retained only until readiness, data safety and retirement authorization are proven. Durable installation data and shared private Node stay in their existing locations.

**Zero downtime:** no — **Data rewrite:** no

**Steps**

1. Enter the first layout-changing dev upgrade through the verified new terminal bootstrap or the updated IDE package that embeds it. Resolve the incumbent through the old managed receipt or a qualified legacy handoff. A legacy real directory is eligible only with exact local owner, executable/source and lifecycle proof. Present an existing stopped or unknown installation accurately and preserve it if handoff evidence is insufficient. — ↩ rollbackable
2. Build, inventory, and seal one version while the incumbent continues serving. Keep earlier receipt and source-reader behavior available to recover in-flight operations. — ↩ rollbackable
3. Confirm graceful shutdown and released ownership. If the old stable name is a real directory, record both names and move it by an exclusive same-volume rename to the reserved previous location. Existing managed releases under releases/<id> stay where they are. Complete the existing migration check/run/test handoff as required. — ✕ non-rollbackable _(needs: `Code placement remains recoverable. A data-mutating migration may limit restart of the predecessor.`)_
4. Install the stable alias, verify new authenticated readiness and commit selection. Use the recorded link and selected release to finish forward after a crash, or restore the placement and restart the incumbent when safe. — ↩ rollbackable _(needs: `Rollback requires confirmed new process exit and demonstrated old-data compatibility.`)_
5. After the registered successor is ready, the predecessor is closed, and any earlier launcher/TUI/control actor has released its files, retire only the recorded owned prior code. Resume bounded retirement from the persisted cleanup record after interruption. — ✕ non-rollbackable

**Backward compat:** Use one resolver that reads unchanged bundle and old managed dev receipts as well as new dev bindings. Continue unfinished old-format attempts through their old-format reconciliation. First new-format use requires the updated verified launcher and IDE artifacts. Existing wire APIs, socket and public status fields are preserved. Earlier assets may require refreshing before they can manage a new-layout dev install.

## 9. Alternatives considered

### 9.1 a1: Timestamped version with private release lookup — **CHOSEN**

Build in the final directory and add a private mapping from release identity to its verified version directory.

Keep one per-attempt build tree at the requested timestamped path. A private release binding identifies the verified physical directory for existing receipt and launch consumers. The stable symlink is switched during the existing managed operation, with a durable cutover record covering shutdown, launch and cleanup.

### 9.2 a2: Timestamped version fields on controller selection

Carry the version directory directly in selected and pending controller records.

Use the same timestamped directory and stable link, but persist addresses directly in the selected installation and candidate operation records. Have controlled launch and recovery resolve paths through the current controller revision.

**Rejected because:** Viable, with wider persistent schema coupling.

## 10. References

- **[[c1]]** `analyze-bundle` `s1 analyze bundle on dev build and immutable candidate identity`
- **[[c2]]** `analyze-bundle` `s1 analyze bundle on installed control and lifecycle boundaries`
- **[[c3]]** `analyze-bundle` `s1 analyze bundle on recovery and native acceptance fixtures`
- **[[c4]]** `prior-artifact` `docs/standalone/build-dev-daemon-upgrades-once-switch-E20261210cde1f331/ISSUE.md`
- **[[c5]]** `code` `src/installer/dev-payload.ts:150-177`
- **[[c6]]** `code` `src/installer/installed-receipt.ts:56-71`
- **[[c7]]** `code` `src/installer/manager.ts:543-578`
- **[[c8]]** `code` `src/installer/manager.ts:824-850`
- **[[c9]]** `doc` `https://developer.apple.com/library/archive/documentation/System/Conceptual/ManPages_iPhoneOS/man2/fcntl.2.html`
- **[[c10]]** `doc` `https://www.man7.org/linux/man-pages/man2/syncfs.2.html`
- **[[c11]]** `doc` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S002/LLD.md:357-361`
- **[[c12]]** `code` `scripts/__tests__/installer-exact-manual-qualification.test.ts`
- **[[c13]]** `code` `scripts/__tests__/installer-exact-desktop.test.ts`
