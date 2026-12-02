<!-- insrc:artifact LLD-05067746c91deddd-s2 -->

# LLD: STORY-05067746c91deddd-s2 — Clean project temp storage in the daemon

## Summary

**Epic:** `manage-project-temporary-storage`
**HLD base run:** `wf-1796198484268-9se1w3`
**HLD effective hash:** `cc012f3d99a2...`
**Tracker:** [insors-ai/insrc#461](https://github.com/insors-ai/insrc/issues/461)

Run supervised cleanup hourly by default on each verified backing filesystem. Use the completed Story 1 authority to discover and refresh scopes, classify protected entries and recover durable claims. A qualified native operation revalidates candidate evidence, removes within the managed scope and returns a claim-bound receipt. Publish attempts, coverage and local pressure alerts using the approved retention and 85% threshold.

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

**Stories covered:** `s1`

S1 completed all seven original tasks. Its separately completed corrective build qualified typed scope discovery, durable retention and recovery, and native launch drain. S2 consumes the authority as implemented: reconcile launch and inactivity state before classifying, use retentionAnchor for elapsed time, distinguish scope faults from global binding failure, recover claims by authority enumeration, and supply a native claim-bound verifier for removal. S2 owns whole-subtree stability, contained native removal, scheduling and coverage. The HLD interface sketches predate the corrective build. This LLD records the current consumer signatures under the same capabilities and ownership boundaries.

**Sources:**
- docs/epics/manage-project-temporary-storage-E2026120205067746/S001/BUILD.md
- docs/epics/manage-project-temporary-storage-E2026120205067746/S001/TESTS.md
- docs/epics/manage-project-temporary-storage-E2026120205067746/S001/LLD.md
- docs/standalone/restore-managed-temp-protection-launch-handoff-E2026120270a5cdf4/S001/BUILD.md
- docs/standalone/restore-managed-temp-protection-launch-handoff-E2026120270a5cdf4/S001/QUALIFICATION.md
- src/shared/managed-temp-authority.ts
- src/shared/managed-temp-ownership.ts

## 2. HLD context

> See **HLD-05067746c91deddd** § 2. Framework summary

**Rollout phase:** Phase B — cleanup and steering
**Owns:** `sc3` (Temp cleanup observation)
**Consumes:** `sc1` (Managed temp scope and base), `sc2` (Temp ownership and deletion authority)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Own authoritative base provenance, project and daemon scope, per-user metadata placement, launch reservation and borrower state, process observation, pin lifecycle, claim fencing and recovery, and the MCP/local contracts. Define the supported proof boundary and fail closed when it cannot be established. — owns `sc1`, `sc2`
- `s3`: Own the canonical agent instructions and prove propagation across daemon refresh and packaged hosts. Gate managed requirements against live admitted operations and document compatibility outcomes. — owns `sc4`
- `s4`: Own the producer matrix, scoped child routing, caller-owned shutdown and evidence classification and publication. Qualify actual paths, native cache detachment and durable references, including readiness and sweep outcomes.

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `TempSweepReport`

```typescript
interface TempSweepReport { mode: 'normal' | 'pressure'; beforePct: number; afterPct: number; reclaimedBytes: number; skippedEntries: number; pressurePersists: boolean }
```

**Returns:** `TempSweepReport` — Numeric metrics for a same-filesystem sample pair. reclaimedBytes is an estimate of verified allocation attributable to completed removals when link/allocation accounting supports it, excludes uncertain contributions, and is separate from net volume occupancy change.

**Errors:**
- `Inconclusive observation` when An unsafe or missing volume sample prevents publishing a new numeric report. Record the attempt independently in worker diagnostics.

**Preconditions:**
- Managed root identity validated by Story 1.
- Before and after observations refer to the same backing filesystem.

**Postconditions:**
- The selected starting mode remains fixed for the sweep.
- Skipped entries count encountered items that could not be safely classified or reclaimed after selection, including protected entries. Worker diagnostics distinguish bounded and unsafe coverage.

### 3.2 `TempSweepAttempt`

```typescript
interface TempSweepAttempt { sweepId: string; filesystemId: string; observedAt: number; coverage: 'complete' | 'partial' | 'inconclusive'; coveredScopeKeys: readonly string[]; report?: TempSweepReport; blockedReason?: string }
```

**Returns:** `TempSweepAttempt` — Latest correlated attempt, separate from the last completed report.

**Errors:**
- `Inconclusive attempt` when Volume identity/sample is unavailable or a durable claim cannot proceed.

**Preconditions:**
- Use an attempt identifier unique across worker restarts.

**Postconditions:**
- Attach numeric metrics only for a valid before/after pair. Include protected or unvisited scope reasons in diagnostics. A post-sample above 85% triggers the local event even when scan coverage is partial.

## 4. Data model changes

### 4.1 `Unregistered stability observation` — new

One bounded checkpoint per verified filesystem records candidate root/target identity, relative path, observation origin, comparable elapsed-time anchor and complete subtree metadata fingerprint. Scan fairly by per-scope cursor. Maintain partial walks as progress only; a partial walk never counts as a complete 24-hour endpoint. Persist a completed observation if it fits the bounded checkpoint, favor ready second observations over collecting more first observations, and restart the waiting period when identity, relevant descendants, mount/coverage evidence or time are uncertain. Process large trees using bounded revalidation checkpoints or independent positively absent subtrees only where overlap checks permit. Report candidates for which safe complete observation remains impossible. The S1 claim rechecks the registry revision and target identity. Carry the completed subtree proof to the qualified native handoff and revalidate descendant evidence before quarantine or removal. If complete equivalence cannot be proven, preserve the candidate and reset its observation window.

**Call sites:**
- `src/daemon/threads/main-services.ts`
- `src/daemon/threads/maintenance.ts`
- `src/daemon/threads/admin-status.ts`

### 4.2 `Sweep status and local alert` — new

One backing filesystem has one latest attempt, optionally one last complete numeric observation and one current pressure event. Persist event when possible, keep in-memory blocked diagnostics and distinguish stale results after restart. Deduplicate presentation by sweep ID without changing the next scheduled pass. Include scoped discovery and refresh faults in partial coverage. Invalid global authority or the initial storage sample blocks destructive work.

**Call sites:**
- `src/daemon/threads/admin-status.ts`
- `src/daemon/status.ts`
- `src/cli/panes/ReposPane.tsx`
- `vscode-plugin/src/panels/daemon-gateway.ts`

### 4.3 `Native removal receipt and worker ownership` — new

Each S1 grant identifies one original target and one authority-selected quarantine target. S2 allows one active native removal actor per claim. Recovery requires affirmative prior worker and native actor quiescence, including same-PID worker thread replacement. S2 persists a restart-safe receipt tied to the claim generation, scope/root, original target and quarantine. The authority verifies the receipt through its qualified verifier interface. Preserve ambiguous outcomes and reserve occupied quarantine for claim recovery.

**Call sites:**
- `src/shared/managed-temp-ownership.ts`
- `src/daemon/threads/main-services.ts`
- `src/daemon/threads/maintenance.ts`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc1` | consumes | Consume listScopes() with verified scopes and scoped faults. Apply current daemon project admission to project scopes and include the installation daemon scope. Work only on the sampled backing filesystem. Scoped faults leave healthy admitted scopes available with partial coverage. A global binding or catalog failure blocks destructive work. |
| `sc2` | consumes | Call observeInactivity() before eligibility snapshots to reconcile launches and record conservative current-boot retention. Evaluate elapsed time with retentionAnchor and a comparable clock; retain inactiveAt as original completion. Enumerate outstanding fences via listCleanupClaims() before new claims and use the authority-issued quarantineTarget. Pass the exact observation to compareAndClaim() and honor stale, protected and blocked outcomes. For removed results supply settleClaim(claimId, { kind: 'removed', receipt }) and the qualified receipt verifier. The authority checks both paths are absent. Unchanged settlement requires the exact original and absent quarantine. Preserve unresolved fences. |
| `sc3` | implements | Publish correlated per-filesystem attempts, last valid volume metrics and current pressure. S4 verifies the specified attempt and its covered scope, then checks entry-level outcomes on disk. |

## 7. Error paths

**Error cases**

- **Registry or root is ambiguous** (recoverable)
  - Detection: Snapshot failure, inconsistent record or unexpected root identity
  - Response: Record a scoped discovery or refresh fault and continue with healthy admitted scopes as partial coverage. A global authority or catalog failure blocks destructive work. Preserve uncertain records.
  - User impact: Space may remain occupied until authority recovery.
- **Race after scan** (recoverable)
  - Detection: Claim precondition or target identity no longer matches
  - Response: Skip candidate and re-evaluate on the next scheduled sweep.
  - User impact: Renewed, pinned or newly allocated work survives.
- **Interrupted or partial removal** (recoverable)
  - Detection: Cancellation, I/O failure, or worker crash with a durable claim
  - Response: Enumerate durable claims, confirm prior worker and native actor quiescence, and inspect original and quarantine state. Settle removal only with qualified receipt verification. Preserve partial or ambiguous outcomes.
  - User impact: Some capacity returns on later attempts.
- **Invalid filesystem capacity or changed mount** (recoverable)
  - Detection: Read error, zero/non-finite capacity or differing identities
  - Response: Abort destructive work on invalid pre-sample. If post-sampling fails, mark inconclusive and keep previous completed report.
  - User impact: Diagnostics distinguish missing telemetry from successful reclamation.
- **Alert delivery fails** (recoverable)
  - Detection: Notification sink reports failure
  - Response: Keep report and log failure, with pressure still visible in daemon status.
  - User impact: Pressure remains visible for diagnosis.
- **Namespace mutation during deletion** (recoverable)
  - Detection: Contained primitive reports root, target, ancestor or mount identity change
  - Response: Stop the candidate before further unlink; retain the claim unresolved if deletion progress is uncertain.
  - User impact: Prevents outside-root deletion.
- **Full authority storage** (recoverable)
  - Detection: Claim transaction or checkpoint fails before durable commit
  - Response: Stop new removals, keep existing claims and emit blocked status from memory.
  - User impact: Operator sees a blocked sweep even when the state location cannot write.
- **Bounded traversal cannot verify a tree** (recoverable)
  - Detection: Checkpoint or time limits prevent a complete repeat observation
  - Response: Record partial coverage and reason, rotate scope fairly and preserve the candidate.
  - User impact: Large trees do not hide progress for other scopes.
- **Latest attempt has no valid full coverage** (recoverable)
  - Detection: Cancelled, skipped or invalid observation leaves a stale last-complete report
  - Response: Expose attempt and coverage independently and emit pressure from a measured post-sample where available.
  - User impact: Consumers can detect stale results.
- **Unregistered descendant changes after the last complete observation** (recoverable)
  - Detection: Native handoff cannot reproduce the completed subtree identity and fingerprint.
  - Response: Preserve the candidate and restart the observation window.
  - User impact: The candidate remains until it satisfies the stability requirement.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Exactly 85% before and after | Normal mode and no pressure alert. |
| Unregistered apparent age 26h, descendant changed 1h ago | No deletion until a full 24h stable interval is established. |
| Candidate is a boundary or contains a different-device mount, including a same-device mounted subtree | A recognized mount or boundary uncertainty makes candidate ineligible. Do not rely on device check alone. |
| Claim conflict or protected descendant | Skip without destructive traversal. |
| A post-sample above 85% after a partial pass | Show pressure on the local operator surface with partial coverage and keep configured cadence. |
| Same-device bind mount inserted during scan | Reject the candidate if the containment primitive cannot prove safe traversal. |

## 8. Test strategy

**Test framework:** `Repository test coordinator and Node test runner, with deterministic fixtures and injected clock or filesystem probes where necessary.`

**Test levels**

- **unit** — Mode and retention boundaries
  - Subjects: `Threshold and class policy`, `Unregistered stability`
  - Fixtures: `Fake clock and volume probes`
- **integration** — Authority fencing and alerts
  - Subjects: `Lease/pin races`, `Interruption and restart`, `Alert and status`, `Mount and traversal exclusion`
  - Fixtures: `Owned fixture project roots, protected descendants, injected worker supervisor and notification sink`
- **integration** — Exercise reviewed cross-story failure boundaries
  - Subjects: `Confirmed orphan anchor, interval boundary, and registered normal-only policy.`, `Checkpoint rotation, large subtree progress and descendant change during resumed scans.`, `No destructive call after conflict; verified handling of root/path changes, same-device mount boundaries and partial deletion.`, `Real local CLI or IDE consumer on reconnect; current partial pressure plus failed delivery leaves cadence and admission unchanged.`, `Full control volume keeps blocked and stale numeric status distinct.`
  - Fixtures: `Isolated authority and payload filesystem probes, with interrupted-process and mixed-version test doubles where applicable.`
- **integration** — Verify completed S1 contracts through the S2 worker.
  - Subjects: `Registered retention survives reboot and requires a full proven current-boot interval.`, `A stable root with a changed descendant is rejected at native handoff.`, `Restart recovers a lost claim result and verifies the exact quarantine and removal receipt.`, `Worker replacement within one PID waits for prior native actor quiescence.`, `A scoped discovery or refresh fault reports partial coverage while healthy scopes progress.`
  - Fixtures: `Completed S1 authority, isolated worker and native actor lifecycles, and restart-safe storage.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Threshold and class policy`, `Confirmed orphan anchor, interval boundary, and registered normal-only policy.`, `Registered retention survives reboot and requires a full proven current-boot interval.` |
| `ac2` | `Unregistered stability`, `Checkpoint rotation, large subtree progress and descendant change during resumed scans.`, `A stable root with a changed descendant is rejected at native handoff.` |
| `ac3` | `Lease/pin races`, `Interruption and restart`, `Mount and traversal exclusion`, `No destructive call after conflict; verified handling of root/path changes, same-device mount boundaries and partial deletion.`, `Restart recovers a lost claim result and verifies the exact quarantine and removal receipt.`, `Worker replacement within one PID waits for prior native actor quiescence.` |
| `ac4` | `Alert and status`, `Real local CLI or IDE consumer on reconnect; current partial pressure plus failed delivery leaves cadence and admission unchanged.`, `Full control volume keeps blocked and stale numeric status distinct.`, `A scoped discovery or refresh fault reports partial coverage while healthy scopes progress.` |

## 9. Alternatives considered

### 9.1 a1: Supervised sweeper — **CHOSEN**

Run independent daemon cleanup with ownership fencing.

Use an independent scheduled worker with typed observation and claim outcomes, a qualified containment primitive and correlated pressure status.

### 9.2 a2: Shared compaction cycle

Attach temp scans to database compaction.

Reuse the graph and vector maintenance task timing and perform cleanup inline with storage maintenance.

**Rejected because:** Compaction pressure and cadence cannot satisfy an independent temp schedule and bounded isolation.

## 10. References

- **[[c1]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/HLD.md`
- **[[c2]]** `doc` `/tmp/.insrc/cross-story-design-review-05067746c91deddd.md`
- **[[c3]]** `step-output` `s4`
- **[[c4]]** `step-output` `s5`
- **[[c5]]** `step-output` `s6`
- **[[c6]]** `code` `src/daemon/threads/main-services.ts`
- **[[c7]]** `code` `src/daemon/threads/maintenance.ts`
- **[[c8]]** `code` `src/daemon/threads/admin-status.ts`
- **[[c9]]** `code` `src/daemon/status.ts`
- **[[c10]]** `code` `src/cli/panes/ReposPane.tsx`
- **[[c11]]** `code` `vscode-plugin/src/panels/daemon-gateway.ts`
- **[[c12]]** `doc` `docs/epics/manage-project-temporary-storage-E2026120205067746/S001/BUILD.md`
- **[[c13]]** `doc` `docs/epics/manage-project-temporary-storage-E2026120205067746/S001/TESTS.md`
- **[[c14]]** `doc` `docs/epics/manage-project-temporary-storage-E2026120205067746/S001/LLD.md`
- **[[c15]]** `doc` `docs/standalone/restore-managed-temp-protection-launch-handoff-E2026120270a5cdf4/S001/BUILD.md`
- **[[c16]]** `doc` `docs/standalone/restore-managed-temp-protection-launch-handoff-E2026120270a5cdf4/S001/QUALIFICATION.md`
- **[[c17]]** `code` `src/shared/managed-temp-authority.ts`
- **[[c18]]** `code` `src/shared/managed-temp-ownership.ts`

## Citations

- **[[c1]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/HLD.md`
- **[[c2]]** `doc` `/tmp/.insrc/cross-story-design-review-05067746c91deddd.md`
- **[[c3]]** `step-output` `s4`
- **[[c4]]** `step-output` `s5`
- **[[c5]]** `step-output` `s6`
- **[[c6]]** `code` `src/daemon/threads/main-services.ts`
- **[[c7]]** `code` `src/daemon/threads/maintenance.ts`
- **[[c8]]** `code` `src/daemon/threads/admin-status.ts`
- **[[c9]]** `code` `src/daemon/status.ts`
- **[[c10]]** `code` `src/cli/panes/ReposPane.tsx`
- **[[c11]]** `code` `vscode-plugin/src/panels/daemon-gateway.ts`
- **[[c12]]** `doc` `docs/epics/manage-project-temporary-storage-E2026120205067746/S001/BUILD.md`
- **[[c13]]** `doc` `docs/epics/manage-project-temporary-storage-E2026120205067746/S001/TESTS.md`
- **[[c14]]** `doc` `docs/epics/manage-project-temporary-storage-E2026120205067746/S001/LLD.md`
- **[[c15]]** `doc` `docs/standalone/restore-managed-temp-protection-launch-handoff-E2026120270a5cdf4/S001/BUILD.md`
- **[[c16]]** `doc` `docs/standalone/restore-managed-temp-protection-launch-handoff-E2026120270a5cdf4/S001/QUALIFICATION.md`
- **[[c17]]** `code` `src/shared/managed-temp-authority.ts`
- **[[c18]]** `code` `src/shared/managed-temp-ownership.ts`
