<!-- insrc:artifact LLD-a4fd2ab613f53dc7-s1 -->

# LLD: STORY-a4fd2ab613f53dc7-s1 — Expose immediate shutdown eligibility for the exact live drain

## Summary

**Epic:** `expose-immediate-shutdown-eligibility-exact-live`
**HLD base run:** `wf-1796232578566-58uyzu`
**HLD effective hash:** `694342628b2e...`

Installer discovery will report immediate shutdown eligibility only when the live manager and selected daemon both confirm the same graceful drain. Existing releases can keep using graceful shutdown. The eligibility result is advisory and contains only the identities the IDE needs to match its confirmation to the operation.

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

**Does not apply**: This is a standalone bugfix anchored to an approved issue.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `managedLifecycleControl`

```typescript
daemon.lifecycleStatus(params: LifecycleCredentials | (LifecycleCredentials & { immediateStopOperationId: string })): DaemonIdentity | ImmediateStopStatus
```

**Parameters:**
- `credentials: LifecycleCredentials` — Authenticate against the selected daemon's existing lifecycle admission.
- `immediateStopOperationId: string` _(optional)_ — Select one acknowledged durable graceful operation for read-only verification.

**Returns:** `DaemonIdentity | ImmediateStopStatus` — Ordinary requests keep the identity-only reply. The opt-in response binds the operation ID and exact daemon identity to an eligibility boolean.

**Errors:**
- `shutdown-control-unavailable` when Authentication, operation ID, durable request, selected release or daemon instance does not match.

**Preconditions:**
- The status extension is opt-in and uses the existing private lifecycle dispatch. The requested operation must be the selected installation’s quiescing graceful drain.

**Postconditions:**
- Check the running process’s immediate-exit callback and its current armed graceful request. Require the daemon to be draining under the exact retained request.
- The read-only query performs no arming, draining, lease changes or exit. Ordinary daemon identity and shutdown reply shapes remain compatible.

### 3.2 `openOperationControl`

```typescript
openOperationControl(location: InstallationLocation, store: ControllerStore, operationId: string, ownerNonce: string, handle: (request: ManagerRequest) => Promise<ManagerEvent>, trackOwner?: boolean, inspectImmediate?: (signal: AbortSignal) => Promise<ImmediateStopEligibility | undefined>): Promise<{ close(): Promise<void> }>
```

**Parameters:**
- `location: InstallationLocation` — Bind the private control endpoint to its selected installation.
- `store: ControllerStore` — Check the live lease and current owned record.
- `operationId: string` — Scope the server to a single operation.
- `ownerNonce: string` — Authenticate the current owner using the existing private discovery record.
- `handle: ManagerRequest handler` — Retain ordinary mutation admission.
- `trackOwner: boolean` _(optional)_ — Preserve existing full-lifetime tracking where used.
- `inspectImmediate: read-only owner callback` _(optional)_ — Check graceful acknowledgement and daemon support within the live owner.

**Returns:** `Promise<{ close(): Promise<void> }>` — The existing operation server additionally accepts an authenticated, distinct eligibility frame when the callback is available.

**Errors:**
- `escalation-unavailable` when The owner record or lease changed, the query is malformed, or the live proof is unavailable.

**Preconditions:**
- Register the read-only callback for full-lifetime owner control and the shutdown-only fallback. Require an exact owner record, bounded frame, matching operation and held lease.

**Postconditions:**
- Positive proof requires an observed matching graceful acknowledgement, the same current quiescing operation and an authenticated positive daemon reply. Recheck ownership and state after the daemon reply. A pending acknowledgement yields no proof.
- Use a distinct query envelope that cannot dispatch the mutation handler. Caller-supplied endpoints, process IDs and private credentials are excluded from the IDE boundary.

### 3.3 `discover`

```typescript
discover(location: InstallationLocation, target: Target, operationId: string, signal: AbortSignal): Promise<InstallationInspection & { immediateStop?: ImmediateStopEligibility }>
```

**Parameters:**
- `location: InstallationLocation` — Bind the selected installation and release.
- `target: Target` — Bind canonical discovery to the host target.
- `operationId: string` — Preserve the existing terminal correlation input.
- `signal: AbortSignal` — Cancel the inspection and any pending proof request.

**Returns:** `Promise<InstallationInspection>` — One typed canonical snapshot. When present, immediateStop identifies the live graceful operation, release, and daemon instance within the enclosing installation.

**Errors:**
- `inspection-uncertain` when The base inspection cannot bind its selected snapshot under existing rules.

**Preconditions:**
- Verify the installed control and match raw manager observation to the current controller snapshot. Query the same operation that the snapshot identifies as quiescing.

**Postconditions:**
- Bind the returned operation and release to the unchanged selected snapshot and require a busy observation of that quiescing operation. The instance ID comes from the live owner’s authenticated daemon check against the original graceful request. Older peers, mismatches, malformed replies, timeout and cancellation withhold eligibility.
- Use a single bounded proof attempt of at most one second within inspection cancellation. Failure of the optional proof leaves a valid base observation usable. Final mutation admission stays with the existing owner.
- The consumer can match the advisory tuple after user confirmation by reading a fresh observation. The existing manager still rechecks final mutation admission.

## 4. Data model changes

### 4.1 `InstallationInspection` — field-add

Canonical discovery owns zero or one immediateStop record per observed installation. The record references the single current operation and its exact selected daemon instance and release. It is ephemeral and advisory. The installed manager’s ordinary inspection frame retains its shape. Older canonical assets may omit the field.

```
immediateStop?: { operationId: string; releaseId: string; instanceId: string }
```

**Call sites:**
- `src/installer/discovery-entry.ts:83-123`
- `src/installer/manager-observation.ts:98-164`

### 4.2 `Live graceful drain` — invariant-change

Only the active manager owns the acknowledgement of its graceful request. Record that acknowledgement in memory only after validating the existing reply. The running daemon owns actual immediate-exit support and its armed graceful request. Compare both observations for the same operation and instance. Discard when the owner, phase or request changes, or escalation is already pending or accepted.

**Call sites:**
- `src/installer/manager.ts:542-582`
- `src/installer/operation-control.ts:59-159`
- `src/daemon/application-shutdown.ts:34-70`

### 4.3 `Daemon lifecycle status` — invariant-change

Keep the strict identity-only response for existing callers. An authenticated request with an explicit operation ID uses a distinct status response. The selected daemon compares its current armed graceful request to the exact durable request before reporting support. Older daemons may decline the optional query.

```
ImmediateStopStatus = { operationId: string; identity: DaemonIdentity; eligible: boolean }
```

**Call sites:**
- `src/daemon/installation-lifecycle.ts:24-60`
- `src/installer/lifecycle-evidence.ts:33-40`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Error paths

**Error cases**

- **The exact operation or owner changes** (recoverable)
  - Detection: Re-read the controller snapshot and private owner record after the asynchronous check. Compare the held lease and the operation, release, instance and graceful request identities.
  - Response: Omit eligibility. Keep a valid base observation or use the existing uncertain result if selection itself changed.
  - User impact: The IDE can keep observing the current operation.
- **The installed owner or daemon lacks or rejects the opt-in query** (recoverable)
  - Detection: The bounded private exchange returns unsupported, closes without a matching reply, times out, or reports no support for the live graceful request.
  - Response: Return the base typed result with the eligibility field absent.
  - User impact: Usual graceful progress and later inspection remain available.
- **A stale or malformed proof arrives** (recoverable)
  - Detection: The strict frame parser or exact operation, selected release, daemon instance or owner record comparison fails.
  - Response: Discard the proof. Cancel the dedicated probe on deadline or caller cancellation.
  - User impact: Immediate override stays unavailable for that observation.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A selected owner is quiescing while its graceful acknowledgement is still pending | Report normal progress and withhold immediate eligibility until the owner and daemon both confirm the exact drain. |
| The daemon has begun graceful draining and lacks the qualified exit callback | Return ordinary progress and no immediate eligibility, including on an otherwise eligible target. |
| An immediate request is already pending or has been accepted | Withhold a fresh offer. Existing invocation coalescing and exit observation continue. |
| The drain finishes between observation and explicit confirmation | Existing final admission refuses the stale request. No additional operation is created. |
| An older inspector or owner is active | Ordinary selected installation and graceful progress remain readable when their current evidence is valid. |

**Invariants to preserve**

- ac1. Report an eligible operation only when the exact live owner has acknowledged the graceful request and the selected daemon confirms support for that same drain. [[c3]]
- ac2. Preserve ordinary status, installed-manager inspection and graceful shutdown behavior for existing peers. Missing or unsupported proof leaves the field absent. [[c2]]
- ac3. Probing only reads current state. The existing owner retains final mutation admission for the original operation, without projecting private credentials. [[c5]]
- ac4. A completed, changed, stale, already escalating or uncertain drain cannot publish eligibility. A malformed or late optional reply leaves valid ordinary progress available. [[c1]]

## 7. Test strategy

**Test framework:** `Node 22 node:test through the checkout test coordinator. Extend the existing lifecycle and installer host fixtures.`

**Test levels**

- **contract** — Prove opt-in request validation, exact replies and legacy compatibility.
  - Subjects: `ordinary-lifecycle-status-keeps-identity-reply`, `opt-in-status-proves-only-exact-supported-graceful-drain`
  - Fixtures: `Authenticated managed lifecycle control with a retained graceful request and a replaceable native capability.`
- **integration** — Exercise the read-only proof through actual owner sockets and canonical installed selection.
  - Subjects: `eligibility-probe-never-dispatches-a-shutdown`, `live-manager-eligibility-requires-graceful-ack-and-daemon-proof`, `canonical-discovery-publishes-exact-live-drain-only`, `older-and-unsupported-peers-preserve-graceful-progress`, `stale-owner-or-instance-withholds-eligibility`
  - Fixtures: `Live manager operation before and after its graceful acknowledgement.`, `Selected release fixture with authenticated daemon replies.`, `Old protocol, unsupported native target, superseded or changed owner, and closed or delayed sockets.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `opt-in-status-proves-only-exact-supported-graceful-drain`, `live-manager-eligibility-requires-graceful-ack-and-daemon-proof`, `canonical-discovery-publishes-exact-live-drain-only` |
| `ac2` | `ordinary-lifecycle-status-keeps-identity-reply`, `older-and-unsupported-peers-preserve-graceful-progress` |
| `ac3` | `eligibility-probe-never-dispatches-a-shutdown`, `live-manager-eligibility-requires-graceful-ack-and-daemon-proof` |
| `ac4` | `stale-owner-or-instance-withholds-eligibility`, `older-and-unsupported-peers-preserve-graceful-progress`, `canonical-discovery-publishes-exact-live-drain-only` |

## 8. Migration

**State before:** The installer context in s1 records ordinary typed discovery, a private per-operation owner socket, and daemon lifecycle status with a strict identity-only reply.

**State after:** New peers can prove immediate eligibility during an exact graceful drain. Canonical discovery reports the optional proof from the current operation. Installations with older or unsupported peers continue to report ordinary lifecycle state.

**Zero downtime:** no — **Data rewrite:** no

**Steps**

1. Deploy the updated daemon and owner with their additive opt-in queries along the existing managed release path. Ordinary release activation retains its normal stop and start behavior. — ↩ rollbackable
2. Publish the canonical installer assets that can expose the optional observation and pair them with updated clients. Mixed versions omit eligibility when proof is unavailable. — ↩ rollbackable

**Backward compat:** Ordinary daemon lifecycle status, manager mutation frames, raw installed-manager inspection and stored installation formats keep their existing contracts. Older peers decline the new query or omit the optional field. A consumer that understands the field treats absence as unavailable.

## 9. Alternatives considered

### 9.1 a1: Extend the current read-only discovery — **CHOSEN**

Project an optional eligibility record from the live manager and selected daemon.

The canonical inspector adds one advisory field after verifying selected installation state and querying the live operation owner. The owner checks its acknowledgement and asks the selected daemon for support through authenticated read-only lifecycle status. The existing mutation path remains the final authority.

### 9.2 a2: Add a separate versioned eligibility inspection

Keep the existing discovery frame unchanged and query a separate inspection by exact operation.

Provide a dedicated read-only installed manager inspection mode for immediate eligibility. Its implementation must still bind the current live owner and ask the selected daemon about its exact acknowledged drain. Both IDEs call it alongside ordinary inspection and reconcile results.

**Rejected because:** The separate query can meet the safety checks with duplicated selection and client-side correlation.

## 10. References

- **[[c1]]** `code` `src/installer/discovery-entry.ts:83-123`
- **[[c2]]** `code` `src/daemon/installation-lifecycle.ts:24-60`
- **[[c3]]** `code` `src/installer/manager.ts:542-582`
- **[[c4]]** `code` `src/daemon/application-shutdown.ts:34-70`
- **[[c5]]** `code` `src/installer/operation-control.ts:59-159`
- **[[c6]]** `code` `src/installer/lifecycle-evidence.ts:33-40`
- **[[c7]]** `code` `src/daemon/__tests__/installation-lifecycle.test.ts`
- **[[c8]]** `code` `src/installer/__tests__/operation-control.test.ts`
- **[[c9]]** `code` `src/installer/__tests__/canonical-installer-discovery.test.ts`
- **[[c10]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/LLD.md#46-immediate-shutdown-during-an-existing-drain--new`
- **[[c11]]** `prior-artifact` `docs/standalone/expose-immediate-shutdown-eligibility-exact-live-E20261202a4fd2ab6/ISSUE.md`
- **[[c12]]** `code` `src/installer/__tests__/lifecycle-peer.test.ts`
