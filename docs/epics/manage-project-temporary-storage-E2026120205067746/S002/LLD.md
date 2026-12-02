<!-- insrc:artifact LLD-05067746c91deddd-s2 -->

# LLD: STORY-05067746c91deddd-s2 — Clean project temp storage in the daemon

## Summary

**Epic:** `manage-project-temporary-storage`
**HLD base run:** `wf-1796198484268-9se1w3`
**HLD effective hash:** `cc012f3d99a2...`
**Tracker:** [insors-ai/insrc#461](https://github.com/insors-ai/insrc/issues/461)

Start a single supervised worker per backing filesystem after the authority initializes, hourly by default with configurable interval and class windows of one hour, one day and seven days for scratch, cache and evidence. Mode is fixed for a pass from the unrounded before-sample of the actual backing filesystem. At or below 85% consider only registered confirmed-inactive entries past retention. Above 85% also consider positive absence observed stable for 24 hours, including descendants. Live or uncertain owners, pending launch reservations, pins and overlapping protections are always preserved. Rotation and persisted bounded progress give repeatedly visited scopes a fair share. Stop or drain on shutdown without clearing unresolved claims.

Destructive removal requires a granted authority claim and a platform-qualified contained native operation. Keep traversal anchored to verified handles, use no-follow and no-cross-mount traversal with mount identity including same-device bind mounts, and compare root, target and descendant identities at the transaction boundary. Use a private same-filesystem quarantine only if the platform can prove the atomic handoff and subsequent removal remain within the managed root. Persist or pre-record the claim's quarantine provenance so restart can distinguish original, moved and partially removed states. If any required containment or identity change cannot be safely accounted for, decline that candidate or disable destructive cleanup on that platform. Pathname-based recursive remove after a separate precheck is outside the supported protocol.

Sample again on the same filesystem and publish an attempt and measured result separately from the last successful report. Surface a status-backed local pressure event whenever the measured post-sweep value is above 85%, regardless of protected skips or partial coverage. Persist event when writable and keep an in-memory latest event and local diagnostic when control storage is blocked. The existing daemon.status path exposes this event to the CLI Daemon pane and supported IDE daemon status clients. Clients surface it once per sweep ID per session, including on reconnect when pressure is still current. No delivery to external destinations and no changes to scheduling, retention or admission.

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

**Does not apply**: No earlier Story has an approved BUILD.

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

One bounded checkpoint per verified filesystem records candidate root/target identity, relative path, observation origin, comparable elapsed-time anchor and complete subtree metadata fingerprint. Scan fairly by per-scope cursor. Maintain partial walks as progress only; a partial walk never counts as a complete 24-hour endpoint. Persist a completed observation if it fits the bounded checkpoint, favor ready second observations over collecting more first observations, and restart the waiting period when identity, relevant descendants, mount/coverage evidence or time are uncertain. Process large trees using bounded revalidation checkpoints or independent positively absent subtrees only where overlap checks permit. Report candidates for which safe complete observation remains impossible.

**Call sites:**
- `src/daemon/threads/main-services.ts`
- `src/daemon/threads/maintenance.ts`
- `src/daemon/threads/admin-status.ts`

### 4.2 `Sweep status and local alert` — new

One backing filesystem has one latest attempt, optionally one last complete numeric observation and one current pressure event. Persist event when possible, keep in-memory blocked diagnostics and distinguish stale results after restart. Deduplicate presentation by sweep ID without changing the next scheduled pass.

**Call sites:**
- `src/daemon/threads/admin-status.ts`
- `src/daemon/status.ts`
- `src/cli/panes/ReposPane.tsx`
- `vscode-plugin/src/panels/daemon-gateway.ts`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc1` | consumes | Read admitted project and stable daemon-wide scopes and the verified backing filesystem from Story 1. Apply the same retention and safety rules to each scope. |
| `sc2` | consumes | Consume typed observations, expected generation and authority-issued claim before any destructive action. Settle only after verified unchanged or removed result. Preserve an unresolved claim for recovery or blocked control state. |
| `sc3` | implements | Publish correlated per-filesystem attempts, last valid volume metrics and current pressure. S4 verifies the specified attempt and its covered scope, then checks entry-level outcomes on disk. |

## 7. Error paths

**Error cases**

- **Registry or root is ambiguous** (recoverable)
  - Detection: Snapshot failure, inconsistent record or unexpected root identity
  - Response: Skip affected scope and retain diagnostic reason. Never turn the read failure into positive absence.
  - User impact: Space may remain occupied until authority recovery.
- **Race after scan** (recoverable)
  - Detection: Claim precondition or target identity no longer matches
  - Response: Skip candidate and re-evaluate on the next scheduled sweep.
  - User impact: Renewed, pinned or newly allocated work survives.
- **Interrupted or partial removal** (recoverable)
  - Detection: Cancellation, I/O failure, or worker crash with a durable claim
  - Response: Retain remaining protection and recover against filesystem identity before finalizing or releasing the claim.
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

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Threshold and class policy`, `Confirmed orphan anchor, interval boundary, and registered normal-only policy.` |
| `ac2` | `Unregistered stability`, `Checkpoint rotation, large subtree progress and descendant change during resumed scans.` |
| `ac3` | `Lease/pin races`, `Interruption and restart`, `Mount and traversal exclusion`, `No destructive call after conflict; verified handling of root/path changes, same-device mount boundaries and partial deletion.` |
| `ac4` | `Alert and status`, `Real local CLI or IDE consumer on reconnect; current partial pressure plus failed delivery leaves cadence and admission unchanged.`, `Full control volume keeps blocked and stale numeric status distinct.` |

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
