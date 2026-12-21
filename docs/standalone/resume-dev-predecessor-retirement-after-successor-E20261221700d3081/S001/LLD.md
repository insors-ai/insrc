<!-- insrc:artifact LLD-700d3081a7d6399d-s1 -->

# LLD: STORY-700d3081a7d6399d-s1 — Resume dev predecessor retirement after successor restart

## Summary

**Epic:** `resume-dev-predecessor-retirement-after-successor`
**HLD base run:** `wf-1797851723995-v5xn8q`
**HLD effective hash:** `18adf280d5fb...`

Resume pending POSIX dev predecessor retirement after an authenticated restart of the committed successor. Keep the original cutover proof and use the currently admitted daemon instance to authorize the bounded retirement attempt. Preserve the existing predecessor ownership, archive and deletion checks.

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Data model changes](#3-data-model-changes)
4. [Diagrams](#4-diagrams)
5. [Error paths](#5-error-paths)
6. [Test strategy](#6-test-strategy)
7. [Migration](#7-migration)
8. [Alternatives considered](#8-alternatives-considered)
9. [References](#9-references)

## 1. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 2. Contract details

**Surface level:** internal

### 2.1 `retirePreviousDevVersion`

```typescript
retirePreviousDevVersion(location: InstallationLocation, target: Target, peers: ManagerPeers, successorId: string): Promise<'none' | 'pending' | 'removed'>
```

**Parameters:**
- `location: InstallationLocation` — Canonical installation and local lifecycle endpoint.
- `target: Target` — Target of the installed successor.
- `peers: ManagerPeers` — Existing lifecycle observation and predecessor integrity peers.
- `successorId: string` — Committed successor release ID from the installer or retry entry.

**Returns:** `Promise<'none' | 'pending' | 'removed'>` — Returns none where retirement is unavailable or no intent exists, pending when safe completion cannot be confirmed, and removed once the recorded cleanup is complete.

**Errors:**
- `pending` when Missing or conflicting cutover, readiness, controller selection, endpoint, actor closure, directory or checkpoint evidence.

**Preconditions:**
- Require the matching durable retirement record and original completed cutover. Under existing controller ownership checks, require an idle controller, exact active successor binding, stable daemon alias and recorded predecessor relationship.
- Require an authenticated current READY observation for the exact installation, release and endpoint. If its instance differs from the recorded cutover instance, require the current private daemon identity record to match it and an existing manager activation admission under a start or restart intent to match that record. Bind the admission to the exact successor inventory and an earlier or current revision of the idle controller. Confirm the current daemon socket matches the record before and after observing readiness.
- Acquire the existing exclusive predecessor actor guard before entering any cleanup phase. Keep predecessor integrity and directory and tree checks as the authority for filesystem operations.

**Postconditions:**
- Pin one live instance for the attempt and, for relaunch, pin its authenticated identity record and socket. Recheck live readiness at phase boundaries outside the controller lock and confirm pinned record, socket, selected successor and retirement checkpoint under controller ownership before structural changes. Stop at a safe checkpoint if the instance or selection changes. A later invocation may authorize a new attempt.
- Resume the existing pending, moving and deleting phases idempotently. Before beginning the bounded file-removal pass, revalidate readiness and selection after the quarantine scan. Keep per-entry identity checks and the existing deadline within removal. Hold the predecessor actor guard until the pass and its retained checkpoint are settled.
- Preserve the original cutover and build evidence. Continue archiving owned Git and scratch metadata and preserve edited or uncertain contents. Completion remains limited to the recorded predecessor directory.

## 3. Data model changes

### 3.1 `DevRetirement` — invariant-change

The controller retains one retirement record per selected successor. It points to one prior version binding and one committed successor binding, both local to the same installation. The historical cutover READY identity proves the completed upgrade and remains immutable. A retirement attempt also binds one current daemon identity in memory. For a relaunch, this identity comes from the daemon record and the manager admission for that same selected successor, matched by the installation, endpoint, release and inventory. Existing persisted retirement phases and records remain compatible.

**Call sites:**
- `src/installer/dev-retirement.ts`
- `src/installer/dev-cutover.ts`
- `src/installer/controller-store.ts`
- `src/installer/daemon-identity-record.ts`
- `src/installer/lifecycle-peer.ts`

## 4. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 5. Error paths

**Error cases**

- **A live observation names a different instance without a matching admitted relaunch** (recoverable)
  - Detection: Compare instance, installation, endpoint, release, inventory and private activation evidence. A missing or inconsistent daemon record, socket or admitted start or restart fails the match.
  - Response: Keep retirement pending and preserve the old directory and current checkpoint.
  - User impact: The installed successor can continue serving and the previous version stays on disk.
- **The pinned daemon or selected version changes during retirement** (recoverable)
  - Detection: Recheck the captured current readiness and controller binding between phases. Require the same admitted instance and socket for a relaunch, with unchanged selection, alias and retirement checkpoint at mutation boundaries.
  - Response: Stop before the next filesystem phase. Resume from the retained checkpoint once a later invocation verifies the current instance and owned tree.
  - User impact: The operation can be retried with the same committed successor and preserved cleanup evidence.
- **A predecessor actor still owns the earlier version or its tree differs** (recoverable)
  - Detection: The existing predecessor actor guard, directory identity, current tree proof or metadata checks report a conflict.
  - Response: Keep the owned version or quarantine and its proof. Preserve edited contents.
  - User impact: The earlier release stays on disk until safe retirement is possible.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| The original cutover instance is still ready | The existing verified retirement path proceeds for the committed successor. |
| A same-release restart is verified after a pending, moving or deleting checkpoint | A fresh attempt pins the new current instance and resumes the existing phase with the original predecessor and stored tree proof. |
| An ordinary start finds an already running successor | A later no-op operation does not invalidate the private activation that owns the unchanged live instance. |
| An existing retirement record says removed | Return removed without repeating the scan or deletion. |

**Invariants to preserve**

- The original cutover's retained exact readiness stays immutable. [[c3]]
- Retirement uses the idle committed successor and the exact bound predecessor, with exclusive actor closure and existing tree checkpoints. [[c2]]
- Bundle and legacy layouts retain their established behavior and only the owned predecessor code is retired. [[c7]]

## 6. Test strategy

**Test framework:** `Node 22 test coordinator with TypeScript node:test and existing native installer fixtures`

**Test levels**

- **integration** — Prove that the currently admitted successor can authorize retirement after a fresh start and that conflicts preserve owned state.
  - Subjects: `Retirement resumes after an authenticated restart of the selected successor`, `Retirement rejects conflicting or changing successor readiness`, `Interrupted predecessor retirement resumes safely after a verified relaunch`, `Original cutover instance retirement preserves predecessor actor and metadata checks`
  - Fixtures: `Existing installed-dev-cutover lifecycle fixture with a temporary timestamped predecessor and a managed stop followed by start. Observe the distinct ready instance through the production lifecycle peer and retire through the existing retirement API.`, `Dev-cutover fixture with controlled ownership and phase faults. Exercise pending, moving and deleting checkpoints, a different instance lacking matching restart admission, wrong or replaced endpoint evidence, and a change after an attempt has pinned the current instance.`, `Reuse the existing same-instance, actor closure, edited files and metadata archival cases. Use fixture time controls and owned evidence.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Retirement resumes after an authenticated restart of the selected successor` |
| `ac2` | `Retirement rejects conflicting or changing successor readiness`, `Original cutover instance retirement preserves predecessor actor and metadata checks` |
| `ac3` | `Interrupted predecessor retirement resumes safely after a verified relaunch`, `Original cutover instance retirement preserves predecessor actor and metadata checks` |

## 7. Migration

**State before:** The terminal retry can start a new instance of the selected successor, but the retirement owner still requires the original cutover instance. A retained checkpoint can stay pending after restart. [[c2]] [[c5]]

**State after:** The retirement owner can resume from the existing checkpoint after it proves the current selected successor's admitted relaunch. The controller preserves the original cutover proof and supports all existing retirement records.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Ship the corrected retirement admission with the ordinary installer build. Existing retirement and activation records remain readable. — ↩ rollbackable
2. On the existing terminal retry path, verify the current successor and resume the retained retirement phase. Removal of positively verified predecessor code keeps the existing archival and ownership requirements. — ✕ non-rollbackable

**Backward compat:** Existing APIs, retained phases and layout stay compatible. A runtime upgrade can use the existing pending, moving and deleting records without conversion. Rolling back the admission change restores the old instance-based retry behavior.

## 8. Alternatives considered

### 8.1 a1: Verify the current activation for each retirement attempt — **CHOSEN**

Retain the historical cutover and separately prove the live selected successor.

Reuse the controller's retained activation admission, the current daemon identity record and authenticated lifecycle observation. Bind a retirement attempt to the original cutover or a positively verified relaunch of the same committed successor, and recheck that identity at the existing retirement boundaries.

### 8.2 a2: Persist a separate retirement authorization for every restart

Have the manager reauthorize pending cleanup when it commits a relaunch.

Add a durable retirement authorization that points to the current committed activation. The retirement owner would reconcile that authorization against the original upgrade record and the active successor before acting.

**Rejected because:** A new durable grant duplicates activation evidence and introduces a new crash boundary.

## 9. References

- **[[c1]]** `prior-artifact` `docs/standalone/resume-dev-predecessor-retirement-after-successor-E20261221700d3081/ISSUE.md`
- **[[c2]]** `analyze-bundle` `src/installer/dev-retirement.ts:152-247`
- **[[c3]]** `analyze-bundle` `src/installer/dev-cutover.ts:307-321`
- **[[c4]]** `analyze-bundle` `src/installer/lifecycle-peer.ts:164-197`
- **[[c5]]** `analyze-bundle` `src/installer/terminal-main.ts:100-108`
- **[[c6]]** `analyze-bundle` `src/installer/__tests__/dev-cutover.test.ts:144-234`
- **[[c7]]** `prior-artifact` `docs/standalone/build-dev-daemon-upgrades-once-switch-E20261210cde1f331/S001/LLD.md:254-258`
- **[[c8]]** `analyze-bundle` `src/installer/daemon-identity-record.ts:47-72`
- **[[c9]]** `analyze-bundle` `src/installer/__tests__/installed-dev-cutover.test.ts`
- **[[c10]]** `analyze-bundle` `src/installer/manager.ts:908-965`
