<!-- insrc:artifact LLD-dd79c32976299859-s4 -->

# LLD: STORY-dd79c32976299859-s4 — Continue the agent without overlapping queued chat

## Summary

**Epic:** `present-structured-q-chat`
**HLD base run:** `wf-1796571249933-9yx9h5`
**HLD effective hash:** `9521208c7dee...`
**Tracker:** [insors-ai/insrc#581](https://github.com/insors-ai/insrc/issues/581)

Connect structured questions to the live chat queue so users can keep composing messages while they answer. Submit, Reject and Cancel deliver one immutable outcome to the originating provider session before that chat's queued messages can run; other chats retain their existing concurrency. Reload and process loss reconcile saved intent without blindly repeating an uncertain delivery. Production authoring stays off until protected compatibility cutover and real-provider qualification pass.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Diagrams](#5-diagrams)
6. [Interaction with shared contracts](#6-interaction-with-shared-contracts)
7. [Error paths](#7-error-paths)
8. [Test strategy](#8-test-strategy)
9. [Migration](#9-migration)
10. [Alternatives considered](#10-alternatives-considered)
11. [References](#11-references)
12. [Open questions](#12-open-questions)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`, `s3`

s1: consume sc1/sc2/sc5 unchanged: closed schemas, independent256KiB bounds, logical identity+hash, one unresolved, terminal immutability, resolution uniqueness, host-only admit/activate/delivery, bounded opt-in assistant transport and checkpoints. Qualified779/20 files; actual native CLI delivery explicitly deferred. s2: consume targeted sc3 and native widget/controller: group Submit/Reject/Cancel, owned read-only latch, one actual mutation tail through retry deadlines, immutable terminal and draft overlays/focus. Qualified967/29 files; no provider/storage production authoring. s3: consume sc4 file-capability, physical routing/retention, real fsync publication, immutable anchors and normal async restore; no get/save emulation or timestamp reconciliation. Final correction validates physical committed NDJSON prefix before read/save/mutate/repair, including orphan/torn-tail evidence preservation. Completed approved-with-override;1055/45-file qualification adc04f0a-eac1-41b4-aa57-bc470c89f5e0 on67a3590ae,88 frozen sources,17SIGKILL+15exception cases, p95 input29.6/tab35/hostack181.95ms. S004 must preserve all affected tests, committed-prefix fix, phase semantics, unknown-version refusal and full-session resolution uniqueness. All predecessors intentionally withhold production authoring and native dispatch; S004 adds operational integration, not alternative answer/UI/storage authority. Existing per-session queuev3 concurrency6 and independent tool permissions/workflow approvals remain authoritative. Compatibility marker alone is insufficient to fence pre-feature writers; native provider delivery, final cutover and old-writer quiescence are S004 obligations. No installed VSCodeGUI/physical-power-loss/exactly-once external execution claim is inherited.

**Sources:**
- docs/epics/present-structured-q-chat-E20261206dd79c329/S001/BUILD.md
- docs/epics/present-structured-q-chat-E20261206dd79c329/S001/TESTS.md
- docs/epics/present-structured-q-chat-E20261206dd79c329/S001/LLD.md
- docs/epics/present-structured-q-chat-E20261206dd79c329/S002/BUILD.md
- docs/epics/present-structured-q-chat-E20261206dd79c329/S002/TESTS.md
- docs/epics/present-structured-q-chat-E20261206dd79c329/S002/LLD.md
- docs/epics/present-structured-q-chat-E20261206dd79c329/S003/BUILD.md
- docs/epics/present-structured-q-chat-E20261206dd79c329/S003/TESTS.md
- docs/epics/present-structured-q-chat-E20261206dd79c329/S003/LLD.md
- docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/qualification.json
- docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/SELF-REVIEW.md

## 2. HLD context

> See **HLD-dd79c32976299859** § 2. Framework summary

**Rollout phase:** Phase D — serial delivery and release
**Consumes:** `sc1` (Versioned Q&A request and response vocabulary), `sc2` (Revisioned request aggregate and conditional mutation port), `sc3` (Targeted widget projection and action protocol), `sc4` (Persisted Q&A session capability and compatibility), `sc5` (Delivery intent and session queue barrier)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Pure schema/type vocabulary, deterministic validation/transitions, bounded assistant-envelope decoding and provider-neutral authoring instructions; legacy marker compatibility fixtures. No production question authoring is enabled until the full epic qualifies. Memory mutation binding establishes the consumer contract; physical durable storage and provider continuation are downstream. — owns `sc1`, `sc2`, `sc5`
- `s2`: Inline renderer, tab navigation, controls, requiredness/error/focus behavior, explicit group resolution and immutable summary; draft edit/ack reconciliation against the memory port. Its UI implementation and DOM helpers remain private. Production authoring remains gated pending durable storage and serial delivery. — owns `sc3`
- `s3`: File-backed conditional mutations, session head merging under lock, normal restore/rehydration, reference projections, stale-window conflicts, preserved unknown-version data and older-writer refusal. No CLI dispatch is implemented here. — owns `sc4`

## 3. Contract details

**Surface level:** internal

### 3.1 `createChatQueueStore`

```typescript
createChatQueueStore(deps: SessionQueueStoreDeps & { qaCapability?: 1 }): SessionQueueStore & { qa?: QaQueuePort }
```

**Parameters:**
- `deps: SessionQueueStoreDeps & { qaCapability?: 1 }` — Proposed optional Q&A-aware open; existing non-Q&A/session APIs retain their signatures. QaQueuePort is private to S004.

**Returns:** `SessionQueueStore & { qa?: QaQueuePort }` — Open protected schema4 with private producer gates, continuation metadata and epoch-fenced claims. Existing ordinary messages retain their representation.

**Errors:**
- `StoreUnavailable | StoreBusy` when Queue open/claim fails due to unsupported schema/capability or SQLite contention; no dispatch follows.
- `QaStorageRefused | QaPublicationUncertain` when sc4 refuses a proven no-write operation, or publication/process receipt cannot be confirmed; possible writes remain fenced.
- `QaMutationResult` when The consumed mutation port returns an explicit stale/invalid/not-owner/storage/unsupported refusal rather than an accepted revision.

**Preconditions:**
- Repo-scoped canonical database path; SQLite runtime supports connection-local writer functions; upgrade is exclusive and old-writer/CLI departures positively proven.

**Postconditions:**
- Every Q&A-capable writer uses WAL + synchronous=FULL and v4 connection-local trigger guard; older v3 connections cannot mutate any protected table.
- No implicit downgrade or fallback to unprotected v3 when Q&A data exists.

### 3.2 `createSessionQueueWorker`

```typescript
createSessionQueueWorker(deps: SessionQueueWorkerDeps & { qa?: QaQueueCoordinator }): ChatQueueWorker
```

**Parameters:**
- `deps: SessionQueueWorkerDeps & { qa?: QaQueueCoordinator }` — Consume private queue/head reconciliation and actual provider runner; optional only before Q&A cutover.

**Returns:** `ChatQueueWorker` — Retain existing worker/ordinary submit API; select eligible internal delivery or ordinary row under one session epoch lease.

**Errors:**
- `StoreUnavailable | StoreBusy` when Queue open/claim fails due to unsupported schema/capability or SQLite contention; no dispatch follows.
- `QaStorageRefused | QaPublicationUncertain` when sc4 refuses a proven no-write operation, or publication/process receipt cannot be confirmed; possible writes remain fenced.
- `QaMutationResult` when The consumed mutation port returns an explicit stale/invalid/not-owner/storage/unsupported refusal rather than an accepted revision.

**Preconditions:**
- Fresh schema4 capability if Q&A enabled; ordinary and internal dispatch both enforce transactional gate; no observer-only dispatch.

**Postconditions:**
- Same-session ordinary FIFO waits behind pending/delivery/blocked gate; no change to cross-session REPO_TURN_CAPACITY=6.
- Internal outcomes never flow through ordinary resend/cancel/dismiss/retry commands; busy claims retain intent and retry metadata only.

### 3.3 `sessionQueueWait`

```typescript
sessionQueueWait(row: QueuedMessage, snapshot: SessionQueueSnapshot): SessionQueueWait | undefined
```

**Parameters:**
- `row: QueuedMessage` — Ordinary row
- `snapshot: SessionQueueSnapshot` — Proposed additive private Q&A gate observations from the same SQLite snapshot.

**Returns:** `SessionQueueWait | undefined` — Explain outbox waits; actual admission repeats gate/capacity/FIFO checks inside the claim transaction.

**Errors:**
- `StoreUnavailable | StoreBusy` when Queue open/claim fails due to unsupported schema/capability or SQLite contention; no dispatch follows.
- `QaStorageRefused | QaPublicationUncertain` when sc4 refuses a proven no-write operation, or publication/process receipt cannot be confirmed; possible writes remain fenced.
- `QaMutationResult` when The consumed mutation port returns an explicit stale/invalid/not-owner/storage/unsupported refusal rather than an accepted revision.

**Preconditions:**
- Never use a stale snapshot as dispatch authority.

**Postconditions:**
- Preserve existing wait explanations; Q&A waiting uses a targeted status observation, not fabricated approval or selection.

### 3.4 `createChatPanelHost`

```typescript
createChatPanelHost(deps: ChatPanelHostDeps & { qaAdmission?: QaAdmissionCapability }): ChatPanelHost
```

**Parameters:**
- `deps: ChatPanelHostDeps & { qaAdmission?: QaAdmissionCapability }` — Host-injected Q&A capability bound to current queue claim, canonical repo/session, provider/native session and qualified runtime.

**Returns:** `ChatPanelHost` — Stage bounded candidates, admit/activate through sc2 after terminal+process proof, bind existing sc3/sc4 UI and notify the worker after durable resolution.

**Errors:**
- `StoreUnavailable | StoreBusy` when Queue open/claim fails due to unsupported schema/capability or SQLite contention; no dispatch follows.
- `QaStorageRefused | QaPublicationUncertain` when sc4 refuses a proven no-write operation, or publication/process receipt cannot be confirmed; possible writes remain fenced.
- `QaMutationResult` when The consumed mutation port returns an explicit stale/invalid/not-owner/storage/unsupported refusal rather than an accepted revision.

**Preconditions:**
- Authoring offered only on a fresh schema4 lease with pre-spawn producer reservation, writable sc4 and qualified provider capability.
- Model/browser payload cannot supply nativeSessionId, owner token, admission or delivery methods.

**Postconditions:**
- Candidates alone are nonactionable; no provider call follows UI selection or restoring a pending/terminal widget.
- Ordinary sends keep existing queue path; no direct-run fallback while any Q&A gate or unknown capability exists.
- Head publication remains through sc4; observer refresh updates delivery projections without permitting edits to terminal answers.

### 3.5 `QaHostStore`

```typescript
QaHostStore.commitHost(command: QaHostMutation): Promise<QaMutationResult>
```

**Parameters:**
- `command: QaHostMutation` — Consume unchanged admit/activate/delivery-transition variants; token/proof from current native session/queue owner.

**Returns:** `Promise<QaMutationResult>` — Persist canonical preparing/pending and ready->launch-intent->running->completed or blocked transitions through the existing port.

**Errors:**
- `StoreUnavailable | StoreBusy` when Queue open/claim fails due to unsupported schema/capability or SQLite contention; no dispatch follows.
- `QaStorageRefused | QaPublicationUncertain` when sc4 refuses a proven no-write operation, or publication/process receipt cannot be confirmed; possible writes remain fenced.
- `QaMutationResult` when The consumed mutation port returns an explicit stale/invalid/not-owner/storage/unsupported refusal rather than an accepted revision.

**Preconditions:**
- sc1/sc2 validation, fresh revision and exact identity/hash; file lock and current ownership verified by sc4.

**Postconditions:**
- User terminal response never changes; delivery token is current epoch plus private context validation, not model identity.
- Delivery.blocked remains absorbing under current sc2; no human retry/cancel implementation is authorized by this LLD until its open shared-contract decision is resolved.

### 3.6 `StreamAdapter`

```typescript
StreamAdapter.run(request: TurnRequest, options?: RunOptions): AsyncIterable<TurnEvent>
```

**Parameters:**
- `request: TurnRequest` — Existing provider run/resume handle, fixed originating provider/model/effort/permission scope, canonical encoded outcome and optional qualified qa v1
- `options: RunOptions` _(optional)_ — Existing onSpawn/shouldSpawn/progress/checkpoint hooks and process proof; exact interface retained.

**Returns:** `AsyncIterable<TurnEvent>` — Use existing locally installed Claude/Codex/Vibe adapters and OAuth; a continuation is a new turn resuming the exact native session, not adapter.resume output following.

**Errors:**
- `StoreUnavailable | StoreBusy` when Queue open/claim fails due to unsupported schema/capability or SQLite contention; no dispatch follows.
- `QaStorageRefused | QaPublicationUncertain` when sc4 refuses a proven no-write operation, or publication/process receipt cannot be confirmed; possible writes remain fenced.
- `QaMutationResult` when The consumed mutation port returns an explicit stale/invalid/not-owner/storage/unsupported refusal rather than an accepted revision.

**Preconditions:**
- Provider-specific native qualification passes for binary/version and structured outcome transport; session binding matches canonical origin.
- Durable launch-intent and conditional queue claim precede shouldSpawn; current epoch rechecked immediately before spawn.

**Postconditions:**
- onSpawn receipt and positive process exit retained even if view detaches; adapter.resume only observes existing output and never authorizes a second launch.
- No allowedTools expansion, permission-mode escalation, workflow approval, MCP reconfiguration or direct cloud REST is introduced.

## 4. Data model changes

### 4.1 `Qa producer/session gate (private schema4 row)` — new

One repo/session owns0..1 active gate; gate references exactly one originating turn and its lease epoch/provider-binding digest. Private stage is producer|pending|delivery|blocked; producer exists durably BEFORE granting request.qa or spawning, so producer exit cannot leave an eligibility gap. A candidate request is at most one validated <=256KiB immutable staging payload, with identity/hash and source cursor/native binding; it has no draft, admission or provider authority. If the origin emits no valid group and successful terminal+exit is proven, remove reservation before releasing its lease. A valid candidate remains staged across reload until trusted terminal+process proof lets sc2 admit preparing then activate; install pending gate before ending original queue work. Conflicting second candidate or unresolved source/process evidence retains blocked gate. Head/sc4 remains final authority; reconcile never constructs a request merely from a reference, browser command or gate row. Proposed methods on private QaQueuePort: reserveProducer(token,binding), stageCandidate(token,candidate), reconcile(token,headObservation), claimContinuation(key,claim), attachReceipt(token,receipt), settle(token,evidence). All writes epoch/CAS scoped. Missing/unknown head for an existing gate is blocked, never empty. A stale projection cannot clear a newer gate.

```
qa_gates PRIMARY KEY(session_id); origin_turn_id, producer_epoch, provider_binding_hash, stage, identity_json?, candidate_json?, candidate_hash?, resolution_id?, updated_at. CHECK constraints and closed parsing; no freeform answer log.
```

**Call sites:**
- `vscode-plugin/src/chat/chat-queue-store.ts`
- `vscode-plugin/src/chat/chat-queue-worker.ts`
- `vscode-plugin/src/chat/chat-panel.ts`

### 4.2 `Private unique continuation and immutable origin binding` — new

A resolved QaRecord owns exactly one logical outcome identified by full identity + resolutionId. It maps0..1 to qa_continuations via deterministic SHA256 of the canonical tuple (repoKey,sessionId,originTurnId,requestId,requestHash,resolutionId). Internal table stores metadata/receipt only, not another editable answer copy; QaContinuationItem.response is assembled from the fresh canonical terminal after hash/id verification. Bind provider family, nativeSessionId, original turn/cursor and applicable run config/permission ceiling from host-owned producer evidence, never from mutable current chat controls. Canonical request owns no native provider handle; preserve binding in gate/origin metadata until delivery and recovery retention finish. Unique key+resolutionId and session ensure idempotent reconcile; conflict in identity/hash/binding quarantines. Queue receipts retained through head completion and any uncertain recovery; deletion follows session's safe canonical retention, not user outbox dismiss. An internal row is not counted against the ordinary500-message limit so a full user outbox cannot strand an accepted decision. Internal active rows limited to one current delivery per session; historic completed receipts compact only when canonical completion and all children are verified. A completed head can repair a stale queue row without relaunch; missing row for ready head recreates same key.

```
qa_continuations PRIMARY KEY(key), UNIQUE(session_id,resolution_id); identity_json, origin_binding_json, response_hash, attempt_id?, continuation_turn_id?, claim_epoch?, launch_stage, process_receipt_json?, completion_receipt_json?. No generic user-message actions.
```

**Call sites:**
- `vscode-plugin/src/chat/chat-queue-store.ts`
- `vscode-plugin/src/chat/chat-queue-worker.ts`
- `vscode-plugin/src/chat/chat-panel.ts`
- `vscode-plugin/src/chat/cli-adapter.ts`

### 4.3 `Session lease and transactional eligibility` — field-add

Retain one active lease per session and repository capacity6. Proposed schema4 lease discriminant names ordinary message seq OR internal continuation key (exclusive CHECK), with epoch/window owner/start identity as today. Claim is one BEGIN IMMEDIATE transaction that checks schema4 writer capability, session gate, active lease, capacity and ordinary FIFO. A pending/blocked gate refuses all ordinary claims, including queued retries/review-pane messages. A resolved ready/delivery gate selects its matching internal continuation before ordinary rows even if they have smaller seq; unrelated sessions retain their existing ordering/fairness. A producer reservation belongs to the current ordinary lease; it is not an extra slot. Release original lease only after durable no-request clearance or installed pending gate. Same session locks remain the final OS process barrier; worker must not invoke timeout takeover/kill to bypass unresolved Q&A. Queue/file lock order: claim/reserve in short SQLite transaction, release DB transaction, call sc4 locked mutation, then CAS-reconcile SQLite under retained logical lease; NEVER hold SQLite transaction across await/provider/fsync or file lock and never nest SQLite under file lock. Any crash in the gap leaves a durable gate; ordinary eligibility does not depend on in-memory state or periodic poll freshness.

```
session_leases retains session_id PK and epoch; extend referenced work discriminator for internal deliveries. Existing QueuedMessage/new user enqueue APIs stay unchanged. Snapshot may carry validated private gate metadata for outbox explanation only.
```

**Call sites:**
- `vscode-plugin/src/chat/chat-queue-store.ts`
- `vscode-plugin/src/chat/chat-queue-worker.ts`
- `vscode-plugin/src/chat/chat-queue-setup.ts`
- `vscode-plugin/src/chat/chat-panel.ts`

### 4.4 `Launch/process/completion receipts and reconciliation protocol` — new

Resolution saves terminal+ready atomically in sc4; existing pending gate remains continuously closed. Reconciler validates head then upserts the unique internal row and delivery gate. Under an owned internal lease, persist sc2 launch-intent(attemptId) BEFORE any launch, then a durable queue launch reservation. shouldSpawn rechecks lease epoch, origin/provider binding and exact launch identity immediately before the adapter spawns. onSpawn records pid/start/continuationTurnId plus session-output cursor; commit sc2 running only after durable receipt. If receipt persistence fails after spawn, retain process owner and barrier, never release claim or retry another prompt. A success needs correlated done(ok=true,replayUnsafe!=true), matching native session and positive exit for all relevant child/follow-up chains; then commit sc2 completed before clearing its matching gate/retiring receipt and finishing lease. Crash before any spawn can reuse identical attempt only with positive no-child proof covering the entire prior owner lifetime, not merely absent PID/receipt. Launch-intent alone after host death is ambiguous and blocks: no receipt is NOT proof of no spawn. Existing output marker/cursor plus verified process observation may reconstruct receipt/terminal evidence; reader attach never reissues input. running + live child reattaches observer, keeps lease and blocks ordinary work; running + dead child without complete terminal proof -> blocked(delivery-unknown). Completed head clears stale queue state without dispatch. On new Q&A in a successful continuation, keep same lease while complete old delivery and install/admit the new producer/pending gate; CAS clearing old resolution must not erase a newer gate. Cross-store crash reconciliation is monotonic and conservative; no exactly-once external acceptance claim.

**Call sites:**
- `vscode-plugin/src/chat/chat-queue-worker.ts`
- `vscode-plugin/src/chat/chat-queue-store.ts`
- `vscode-plugin/src/chat/chat-panel.ts`
- `vscode-plugin/src/chat/cli-adapter.ts`

### 4.5 `Protected Q&A-aware cutover, capability and durability` — invariant-change

Current production uses schema3; add protected schema4, not another v2->v3 migration. Before first authoring, take exclusive repo cutover ownership, verify old presence owners, every v3 session lease owner+CLI, recorded per-session process locks/live checkpoints and all captured physical head writers are positively departed. No heartbeat expiry, missing PID start-time, unknown EPERM or empty registry is proof; old host may still write files after SQLite is fenced. Host registration/compatibility inventory coverage is mandatory; if coverage is incomplete require an explicit controlled cold-start maintenance procedure that produces process/lock departure evidence, otherwise disable Q&A and do not claim quiescence. Current upgrader's own new process is exempt only after proving it owns no pre-cutover work; unrelated repos/processes are never killed. Backup via verified SQLite snapshot, preserve ordinary rows/order/retries/window metadata and all sc4 head/rows bytes; sync backup/new DB and parent dirs as qualified. Install v4 writer-function triggers on messages/presence/meta/session_leases/gates/continuations in one transaction, register function only on qualified connections, reject unknown/newer schema, use FULL synchronization on all Q&A-capable writers. An already-open v3 connection must fail DML despite owning v3 function. Persist capability generation and minimum writer before admitting new hosts; migration interrupted => reopen verify completed schema/triggers or refuse, never delete backup to auto-downgrade. After any Q&A admission rollback requires supported export/recovery and verified no live intent/children; never strip qaState or remove gates to force ordinary sends. Runtime authoring requires current schema4 generation+sc4 supported/writable+origin lease+native qualification for exact installed provider binary/version. Capability loss disables new authoring, preserves existing pending/terminal state and blocks unsafe delivery.

**Call sites:**
- `vscode-plugin/src/chat/chat-queue-store.ts`
- `vscode-plugin/src/chat/chat-queue-setup.ts`
- `vscode-plugin/src/chat/chat-queue-worker.ts`
- `vscode-plugin/src/extension.ts`

## 5. Diagrams

- [ER model](./er-model.html)
- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc1` | consumes | Use unchanged schema/canonical hash and independent component bounds. Outcome encoding is fixed host-owned instructions plus canonical QaResponseV1 data; prose is not a permission/command channel. |
| `sc2` | consumes | Use current scoped host mutations and delivery transitions, with current epoch injected into ownership verifier. Terminal answers/resolutionId remain immutable. delivery.blocked is absorbing; explicit retry/abandon is an OPEN upstream decision, not a local extension hidden in S004. |
| `sc3` | consumes | Existing controller/client handles drafts/group resolution and read-only terminal. Host refreshes canonical delivery status after every receipt/reconcile, targeted by full identity+viewGeneration. Reuse existing theme/icon-only status affordances and outbox; no alternate editor. Human recovery buttons are not designed/enabled until the open recovery contract is settled. |
| `sc4` | consumes | All admission/activation/delivery writes go through pinned physical sc4 capability with actual-work serialization, CAS and fsync. Ordinary save/head normalization and damaged committed-prefix refusal remain untouched; unknown/future/storage-unsafe reads block reconciliation and dispatch rather than falling back. |
| `sc5` | consumes | Implement private queue integration for existing QaQueueBarrier/QaContinuationItem lifecycle vocabulary. Derive response from terminal, use deterministic unique key, persist intent before process, preserve concurrency scope and explicit uncertainty. No shared lifecycle variant is silently added. |

## 7. Error paths

**Error cases**

- **Older/unverifiable writers during protected v3->v4 cutover** (recoverable)
  - Detection: Migration inventories presence, every session lease, native CLI identity and per-session live checkpoints/locks; positive processDeparted proof is missing, permissions deny observation, registration coverage is incomplete or a source changes across the exclusive snapshot.
  - Response: Refuse Q&A capability before any producer flag; retain queue/head bytes and backup. Require supported cold-start evidence; do not kill unrelated sessions or infer departure from stale heartbeats.
  - User impact: Ordinary pre-cutover operation may remain available only when no Q&A data/cutover has begun; otherwise chat fails closed with a precise upgrade notice.
- **A pre-Q&A v3 connection attempts to dispatch despite new schema** (recoverable)
  - Detection: A real already-open v3 connection hits a v4 writer-function trigger or newer-schema open check; old active processes were required to depart before migration.
  - Response: SQLite rejects every protected mutation, including meta/presence/lease tables. No v3 fallback. Cross-process qualification must demonstrate both connection fencing and actual old-process quiescence.
  - User impact: Reload/update older windows; saved questions are not overwritten or bypassed.
- **Candidate source or native session binding is invalid** (recoverable)
  - Detection: Candidate identity/hash differs from bounded staging payload, source turn/cursor/nativeSessionId does not match host receipt, parser reports conflicting groups, or terminal/exit proof is absent.
  - Response: No canonical activation; gate remains blocked on unverifiable producing work. A merely malformed request with no valid candidate may finish as diagnostic only after clean terminal+exit. Replay cannot create admission authority.
  - User impact: Questions may show Preparing/unavailable; no editable group or overlapping same-session dispatch.
- **Storage/head corruption or unsupported sc4 capability** (recoverable)
  - Detection: sc4 inspect/read refuses unknown version, duplicate/conflicting records, missing/damaged committed rows, root ambiguity, Git-protection loss or inability to sync; existing gate/head presence prevents absence fallback.
  - Response: Leave physical evidence untouched; do not clear gate or enqueue from transcript snapshots. Definitive no-write and uncertain publication remain distinct; reconcile retries actual settled operations under current owner.
  - User impact: User edits/outcome remain retained; same-session messages wait for safe storage recovery.
- **Head-to-SQLite crash or uniqueness conflict** (recoverable)
  - Detection: Reconciliation sees terminal ready without internal row, an internal row with mismatched immutable hash/binding, stale launch metadata, or completed head with leftover gate.
  - Response: Upsert same key only from canonical matching terminal; CAS removes only proven obsolete completed metadata. Quarantine conflicting payloads. Never fabricate an empty head or second resolution.
  - User impact: Accepted decisions survive restart and cannot be replaced or sent twice because of ordinary queue retries.
- **Spawn boundary becomes uncertain** (recoverable)
  - Detection: Persisted launch-intent/reservation exists but the previous owner died without complete no-child proof, or onSpawn/process receipt persistence failed after possible spawn.
  - Response: Retain claim/process ownership, fence ordinary messages and retry only receipt/status writes. Reattach output if correlated. Persist blocked(delivery-unknown) when exact dispatch/completion cannot be proven. No automatic second prompt and no blind ordinary retry.
  - User impact: Needs-attention delivery is visible; original submitted/rejected/cancelled decision remains immutable.
- **Producer/continuation process terminal and exit disagree** (recoverable)
  - Detection: Result event arrives without actual exit, exit arrives without a trustworthy complete terminal, native session mismatch or replayUnsafe=true; background permission follow-up chain remains unresolved.
  - Response: Keep session lease until all relevant process exits settle; no timeout means delivered. Failed pre-spawn work reuses identical attempt only with positive no-child proof; observed post-spawn failure becomes blocked(failed/unknown).
  - User impact: Same-session queue pauses; Stop does not implicitly cancel a question or convert an uncertain delivery into success.
- **Current owner/view/provider capability changes while work awaits** (recoverable)
  - Detection: Fresh epoch/current-view checks fail, installed CLI capability differs from qualification, current chat controls changed after origin or provider no longer available.
  - Response: Recheck before file publication and shouldSpawn; refuse stale owner; preserve fixed origin binding. Different current provider/model/session never retargets an old outcome. Old view cannot recover delivery.
  - User impact: No cross-session/provider continuation; supported current owner can reconcile without changing user answers.
- **Queue write is busy, full user outbox or persistence fails** (recoverable)
  - Detection: BEGIN IMMEDIATE returns StoreBusy/disk failure or ordinary enqueue reaches500; internal continuation write and durable completion have independent failure evidence.
  - Response: Retry queue bookkeeping with bounded scheduled backoff; do not retry external action. Internal metadata is not refused solely because ordinary outbox is full. Failed completion/cleanup keeps gate closed until canonical completed is proven and CAS cleanup succeeds.
  - User impact: Ordinary sends report existing enqueue refusal; an already accepted Q&A outcome is not lost.
- **Human requests retry/abandon on absorbing delivery.blocked** (recoverable)
  - Detection: Existing sc2 transition validator rejects outgoing transitions from blocked; no approved recovery method/disposition currently exists.
  - Response: Keep blocked and retain diagnostic; no recovery button or hidden forced transition in the base contract. Resolve the explicit upstream recovery decision before PLAN/build can implement the HLD recovery promise.
  - User impact: User must be shown the design gap and approve a specific policy/contract change; automatic resend is never the fallback.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Different chats have ordinary work while one is answering questions. | Only the gated session waits; other sessions retain capacity6/FIFO/ownership. Q&A waiting holds no idle CLI or active execution slot after producer exit. |
| A user submits while another window is reconciling the same saved group. | sc2 CAS picks one immutable terminal; unique full identity/resolution key picks one internal delivery. Stale UI receives canonical state, no second prompt. |
| 100 historic groups, reused request IDs on different turns, Unicode identity maximums and duplicate transcript anchors. | Consume full identity/hash, session resolution uniqueness and S003 reference dedup; origin handles cannot be inferred from request ID alone. |
| A continuation asks another Q&A group before ordinary queued messages have run. | Existing lease retains exclusivity until old delivery completes and new producer/pending gate is durably installed. Conditional cleanup of old resolution cannot clear new gate; pending questions remain visible. |
| Question group is rejected or cancelled while draft saving was delayed. | Keep S002 actual-tail/retry/decline fences. Only durable sc2 terminal creates delivery; no draft completeness requirement or changing accepted response. |
| User changes provider/model in the shown chat, switches panes, closes panel or daemon restarts. | Outcome uses persisted originating provider/native handle and permitted run config. Views dispose independently; worker/session owner and file/SQLite state, not daemon/chat visibility, govern delivery. |
| Clean candidate-producing process exits just as another message is queued. | Producer reservation was durable before initial spawn and is replaced with pending gate before ordinary lease finish; no zero-gate eligibility gap. |
| An internal item is offered a normal cancel/resend/dismiss/retry-now action. | Private internal table is not addressable by user-message sequence/actions. Delivery recovery, if approved, uses separately targeted explicit human authority. |
| Unrelated legacy selection, tool permission or workflow artifact approval appears during a Q&A-enabled turn. | Existing dedicated explicit gates still apply; Q&A submission does not grant a tool, add allowedTools, approve an artifact or synthesize a permission reply. |
| A valid request/response/draft reaches its independent exact256KiB limit. | Transport framing and prompt encoding add no lossy truncation; internal metadata stores only immutable hashes/bindings, not a second editable draft. Reference UI and acknowledgement budgets remain unchanged. |

**Invariants to preserve**

- s1 analyzeBundles[0] plus direct source checks: canonical sc1/sc2/sc5 schemas, unique resolution IDs, scoped identity/hash and immutable terminal outcomes; only private host proof/tokens authorize admission/delivery. [[c1]]
- s1 analyzeBundles[0]: existing session queuev3 already has epoch-fenced per-session leases and capacity6; ordinary FIFO and cross-session scope cannot become a global Q&A lock. [[c1]]
- s1 epicImpact s2: actual-work retry serialization, read-only latching, explicit group actions, dirty overlays and focus/tab behavior remain the existing sc3 contract. [[c1]]
- s1 epicImpact s3 and source reconciliation: pinned physical sc4 ownership, fsync acknowledgement, unknown-version refusal, generic-save preservation and committed-prefix corruption refusal remain mandatory. [[c1]]
- s1 analyzeBundles[0]: CLI run/resume and process receipt boundaries remain independent from tool permissions, workflow approval and daemon state; no untrusted model/browser ownership. [[c1]]

## 8. Test strategy

**Test framework:** `Use existing node:test and node:assert/strict suites found by test.locate, existing injected SqliteDatabase backed by node:sqlite for real files, production adapters/session-output and owned child-process helpers, and S002/S003 real Chrome nonce-shell fixtures. Run via the canonical coordinator in docs/testing.md on Node22.22.1+ within22; no raw emitting build or test runner. Keep all native LLM/provider probes sequential. Tests requiring unavailable providers/platform proofs are explicitly blocked, not silently skipped/pass; final enablement requires actual retained evidence. Extend the frozen-source S003 qualification driver approach for affected predecessors and exact named-case completeness, using new S004 evidence destinations so historical qualifications remain intact.`

**Test levels**

- **unit** — Prove deterministic eligibility, immutable correlations and no authority from snapshots before filesystem/provider integration.
  - Subjects: `Q&A gates preserve same-session FIFO and existing cross-session capacity`, `Q&A continuation claims are unique epoch-fenced and immune to ordinary message actions`
  - Fixtures: `Extend vscode-plugin/src/chat/__tests__/chat-queue-store.test.ts and chat-queue-worker.test.ts patterns: explicit single/multi-window epochs, full identity+hash+resolution keys, duplicate reconciliation, conflicting provider bindings, exact request/response limits, known busy/no-write versus ambiguous publication.`, `Ordinary message head/ack paths and retry/resend/cancel/dismiss bypass attempts; a stale eligibility snapshot followed by concurrent gate creation must fail transactional acknowledge. Private internal keys cannot be addressed with a user seq.`, `One pending chat and >=7 other chats: same-session FIFO gated, capacity remains6 across unrelated sessions. Old result/clear callbacks after a newer request cannot clear its gate. Canonical ready/completed/future/missing/damaged head observation truth table.`
- **integration** — Use actual SQLite connections, canonical head/rows storage and process ownership to prove no eligibility or launch gap.
  - Subjects: `native producer proof installs pending Q&A without an eligibility gap`, `Submit Reject and Cancel deliver immutable outcomes before queued messages`, `head queue and process crashes never lose outcomes or blindly replay prompts`, `protected Q&A schema cutover fences real v3 connections and unverified old processes`
  - Fixtures: `New proposed vscode-plugin/src/chat/__tests__/qa-session-queue.test.ts, qa-session-delivery.test.ts and qa-session-cutover.test.ts; reuse production createChatQueueStore/createQueueFactory/createSessionQueueWorker, real createQaFileBinding and owned local temp roots.`, `Pause producer between reservation/spawn/candidate/terminal/exit/head admit/activate/gate pending/original lease finish; race independent connection ordinary acknowledge at each point. Test absent candidate, malformed group, duplicate candidate and source mismatch.`, `Crash every boundary: terminal+ready head before queue upsert; unique upsert before claim; claim/launch intent/reservation before spawn; actual spawn before receipt; receipt before running; terminal before exit; exit before completed; completed before gate cleanup/queue finish. Parent owns SIGKILL and awaits actual child departure; cold independent processes reopen. Negative control proves missing receipt/PID/heartbeat is not no-child evidence.`, `Two v3 handles opened BEFORE migration: real trigger refusal for all protected DML, preserved ordinary rows/retries/order and backup/DB bytes, live/dead/reused/EPERM/unknown host+CLI observations, v3 session leases absent legacy lease table, missing registration coverage, new connection downgrade, unsupported runtime/no function, interrupted migration. Never label SQL fences as filesystem old-writer proof.`, `Storage/generic metadata/replay/retention races retain the committed-prefix fix and fsync acknowledgements; full user outbox cannot suppress terminal delivery. Faulted completion/receipt write never replays external input. Same native process alive across panel close keeps ownership.`
- **integration** — Exercise normal host/browser UX and actual targeted commands against the disk/queue path.
  - Subjects: `Q&A restore and delivery status preserve native widget targets and independent approvals`, `Submit Reject and Cancel deliver immutable outcomes before queued messages`
  - Fixtures: `Extend native file-backed Chrome and ordinary host fixtures from vscode-plugin/src/chat/__tests__/qa-session-browser.test.ts and qa-session-restoration.test.ts: pending typing still queues normal messages, all terminal kinds, reload/switch and generation expiry, same canonical correction message ordering and no duplicate widget.`, `Show waiting/delivery/needs-attention through existing themed icon-only widget/outbox surfaces; no additional editor. Verify no misleading Delivered on process ambiguity, keyboard navigation/focus/IME/retry fences remain intact. Render statuses on canonical worker updates in visible view, discard old-view updates.`, `Tool permission and workflow approval requests stay separate: spy on approval/grant methods; forged qa-admit/delivery/browser ids cannot grant or enqueue. Provider/model changes do not retarget origin. A continuation generating a new Q&A transfers the gate without letting an ordinary row overtake.`
- **live** — Release qualification of actual installed CLI request transport and originating-session continuation; fixture-only results cannot enable authoring.
  - Subjects: `Claude Codex and Vibe native Q&A outcomes resume the exact originating session`
  - Fixtures: `New proposed vscode-plugin/src/chat/__tests__/qa-session-native.test.ts with explicit native opt-in and owned child/profile/output roots. Record binary path/digest/version/argv capabilities, nativeSessionId, origin/continuation turn/cursor, normalized request/outcome hashes and positive process exit; never answer bodies/auth material.`, `Run Claude, Codex and Vibe serially through actual CLI adapters/OAuth: request fixed benign mixed question group, Submit/Reject/Cancel, follow-up correction, origin binding, second group, real reload output observation and actual benign tool-permission denial independent from Q&A. Assert provider transcript/result receives one exact canonical outcome before queued message markers.`, `Qualify CLI parser item-final/cumulative/UTF8/checkpoint behavior and replayUnsafe using native outputs; prove missing transport support is disabled with explicit diagnostic. No globally registered MCP changes, native-tool privilege additions or direct REST.`, `Pause/terminate only owned fixture processes to verify pre-spawn safe retry proof and post-spawn uncertain delivery fence; never kill another user's session. Actual external prompt acceptance is at-most-one automatic dispatch, not exactly-once. Missing provider/auth/quota/native launch access blocks release and requires input, not a weaker test.`
- **smoke** — Bind full end-to-end release proof to approved designs and exact frozen source inputs.
  - Subjects: `S004 full affected qualification preserves S001 S002 S003 contracts and reference budgets`
  - Fixtures: `Canonical backend/native/workspace build; extension host/webview typechecks/bundle; browser import/CSP boundaries; every required/affected S001/S002/S003 fixture plus new schema/queue/setup/outbox/session-lock/process/extension wiring/native probes. Only previously disclosed chat-panel fixture may use force-exit; new fixtures close naturally.`, `Reference32questions/32options/256KiB components and100historic groups, >=100trusted edits/40tabs: p95 input<=100ms/tab<=150ms/durable ack<=500ms; real disk/SQLite/provider scheduling separated. Persist raw samples, exact head bytes, machine/runtime/CLI versions, all source/log hashes and canonical gate results.`, `Freeze before/after manifest, approvals/upstream content hashes, generated companions, literal named-case completeness, reached crash boundary accounting and all child/group cleanup. No source drift/skips/missing cases or installed-VSCodeGUI/physical-power-loss claim. Authoring capability enabled last, only for the qualified binary/version and protected generation.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Q&A gates preserve same-session FIFO and existing cross-session capacity`, `native producer proof installs pending Q&A without an eligibility gap`, `Q&A restore and delivery status preserve native widget targets and independent approvals` |
| `ac2` | `Submit Reject and Cancel deliver immutable outcomes before queued messages`, `Q&A continuation claims are unique epoch-fenced and immune to ordinary message actions`, `Claude Codex and Vibe native Q&A outcomes resume the exact originating session` |
| `ac3` | `head queue and process crashes never lose outcomes or blindly replay prompts`, `protected Q&A schema cutover fences real v3 connections and unverified old processes`, `Q&A restore and delivery status preserve native widget targets and independent approvals` |
| `ac4` | `Claude Codex and Vibe native Q&A outcomes resume the exact originating session`, `Q&A restore and delivery status preserve native widget targets and independent approvals`, `S004 full affected qualification preserves S001 S002 S003 contracts and reference budgets` |

## 9. Migration

**State before:** s1.analyzeBundles[0] and s1.epicImpact: S001 schema/transport, S002 widgets and S003 durable storage/restore are completed and qualified; production authoring is absent. Current createQueueFactory selects protected session-leases schema3, with capacity6 and no Q&A eligibility table/internal item. Older v3 workers can still perform ordinary queue actions and generic file writes. Current sc2 delivery.blocked is absorbing. The latest S003 qualified physical-prefix corruption fix is a required baseline.

**State after:** A protected schema4 queue owns per-session producer/pending/delivery/blocked gates and unique internal continuations while sc4 files remain canonical answer/outcome authority. Actual installed provider qualification plus storage/queue/writer/process capability permits host-injected authoring. Same-session outcomes precede queued messages, unrelated chats retain capacity6, restart reconciles monotonic intent without blind replay. Explicit blocked-delivery recovery is subject to the unresolved upstream policy; no hidden transition or recovery enablement is included.

**Zero downtime:** no — **Data rewrite:** yes

**Steps**

1. Resolve the blocked-delivery recovery policy before PLAN/build. If explicit retry/abandon is required, govern a precise sc2/HLD amendment and any sc3/sc4 compatibility consequences first; do not implement from an unapproved LLD open question. — ↩ rollbackable _(needs: `S004 LLD decision recorded; affected shared-contract owner approvals current.`)_
2. Implement private schema4 data/eligibility/receipt primitives and coordinator integration behind authoring-disabled capability, retaining ordinary v3 path only while no Q&A cutover/data exists. Extend exact named-case and native provider fixtures without modifying historical evidence or sc1/sc3 answer semantics. — ↩ rollbackable _(needs: `Approved S004 LLD and PLAN; S001/S002/S003 baselines current.`)_
3. Qualify real v3->v4 migration, already-open old connection fencing and all process/writer quiescence proofs on owned fixtures. Define the controlled cold-start maintenance receipt and reject unknown/unregistered inventory coverage; this is a release blocker, not an assumed operator promise. — ↩ rollbackable _(needs: `No Q&A production data; complete registry/process evidence and qualified native platform.`)_
4. Enter controlled repository upgrade: stop admission to this repository, drain or retain owned live turns, have older affected windows close without killing unrelated work, positively prove recorded old owners/CLIs/head writers have exited, capture and synchronize backup, then atomically install schema4 metadata/lease discriminant/tables/triggers and verify on a fresh connection. — ✕ non-rollbackable _(needs: `Exclusive cutover ownership; all old-writer/process proofs; no unknown live native work.`)_
5. Before any question is admitted, qualify actual Claude/Codex/Vibe native transport and originating-session Submit/Reject/Cancel delivery sequentially, failure/reattach cases, independent approvals, full affected tests/builds/browser/CSP/latency and frozen source/evidence completeness. Persist qualifying runtime capability tied to protected queue generation. — ↩ rollbackable _(needs: `Authoring remains disabled; native provider/auth/platform availability; all required tests pass without silent skips.`)_
6. Enable host-supplied qa version1 only after all S004 release gates pass. Reserve producer gate durably before each eligible launch. A provider binary/version/capability change disables new authoring until requalified, preserving already saved state and barriers. — ✕ non-rollbackable _(needs: `Human S004 BUILD approval and final release qualification; schema4+sc4+provider capability current.`)_
7. For operational disablement, stop new authoring and let supported current readers/workers retain reconciliation and pending drafts. Never restore a pre-v4 database, strip qaState or drop a live gate while outcomes/receipts/children remain. Any downgrade/export needs separate verified recovery with all old/new ownership and process proofs; restoring a backup is not a routine feature toggle. — ✕ non-rollbackable _(needs: `No blind replay or canonical outcome removal; safe retention and recovery policy.`)_

**Backward compat:** No user message or schema/answer UI redesign. Existing provider authentication, permissions, legacy selection, ordinary outbox actions and capacity6 remain compatible on current readers. Existing public QueuedMessage retains its shape; internal continuation is private. All old v3 connections must be fenced and their actual processes quiescent before first Q&A. Schema4 is deliberately unreadable/writable to older plugins; code rollback after cutover cannot reopen it as v3. No Q&A head conversion/backfill, historical snapshot rewrite or automatic downgrade. Human recovery is not compatible by assertion: its open decision must govern any consumed-contract extension.

## 10. Alternatives considered

### 10.1 a1: Private continuation table beside existing user messages — **CHOSEN**

Extend the protected session queue with per-session gates and uniquely keyed internal deliveries, consuming canonical sc4 state.

Retain the existing ordinary messages schema/API and session-lease concurrency scope. Add a private per-session gate and continuation metadata table in the same SQLite database. Session heads remain sole response/draft authority. Queue selection and transactional acknowledge enforce the gate for every dispatch; internal continuation takes precedence within its own session, never becomes an editable/cancellable ordinary outbox message. Reconcile immutable sc4 terminal+ready intent into a deterministic unique continuation key. A protected Q&A-aware queue schema fences older v3 workers. Native provider delivery consumes existing run/resume/process contracts. Explicit blocked-delivery recovery remains a separately identified consumed-contract question rather than an invented transition.

### 10.2 a2: Discriminated items in the existing messages table

Add an internal qa-continuation kind to every queue row and carry its metadata in the existing table.

Use the same canonical session state and protected cutover, but migrate messages to an explicit tagged union for user rows and internal continuation rows. A private session gate plus unique delivery key enforce precedence and claims; every existing queue reader, outbox mapper, retention operation, resend/cancel/retry command and runner must discriminate the new kind without treating Q&A delivery as a user message. Native processes and immutable terminal semantics remain the same.

**Rejected because:** Can meet all runtime criteria but unnecessarily broadens ordinary message/outbox/action APIs and increases internal-message replay risk. Does not eliminate sc2 recovery or protected-cutover obligations.

## 11. References

- **[[c1]]** `analyze-bundle` `s1.analyzeBundles[0]` — "Analyzer symbol/data-model/usage/text/test/file profiles located shared QaHostStore/QaProducerProof/QaContinuationItem, createChatPanelHost, createSessionQueueWorker and sessionQueueWait. Graph caller"
- **[[c2]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/HLD.md`
- **[[c3]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S001/BUILD.md`
- **[[c4]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S002/BUILD.md`
- **[[c5]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/BUILD.md`
- **[[c6]]** `code` `src/shared/chat-qa-state.ts:58`
- **[[c7]]** `code` `vscode-plugin/src/chat/chat-queue-store.ts:203`
- **[[c8]]** `code` `vscode-plugin/src/chat/chat-queue-setup.ts:103`
- **[[c9]]** `code` `vscode-plugin/src/extension.ts:969`
- **[[c10]]** `step-output` `s4`
- **[[c11]]** `step-output` `s5`
- **[[c12]]** `step-output` `s6`
- **[[c13]]** `step-output` `s7`
- **[[c14]]** `step-output` `s3`
- **[[c15]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/qualification.json`

## 12. Open questions

- Delivery recovery policy (blocking before PLAN/build): sc2 currently makes delivery.blocked absorbing, but the HLD describes explicit human retry/cancellation of delivery. Should S004 first propose a narrowly scoped, separately approved sc2/HLD recovery amendment (recommended), defining new-attempt authorization, positive prior-process exit proof and explicit abandon semantics without changing the accepted terminal response; or retain blocked delivery as a permanent same-session fence requiring controlled manual recovery? No recovery transition, button, fabricated completion or automatic resend is authorized until this decision and any affected upstream approval are recorded.

## Resolved questions

- `qf8067d2f` — Delivery recovery policy (blocking before PLAN/build): sc2 currently makes delivery.blocked absorbing, but the HLD describes explicit human retry/cancellation of delivery. Should S004 first propose a narrowly scoped, separately approved sc2/HLD recovery amendment (recommended), defining new-attempt authorization, positive prior-process exit proof and explicit abandon semantics without changing the accepted terminal response; or retain blocked delivery as a permanent same-session fence requiring controlled manual recovery? No recovery transition, button, fabricated completion or automatic resend is authorized until this decision and any affected upstream approval are recorded.
  - **resolved**: Provide explicit, complete recovery; permanent chat blocking is unacceptable. Rework the affected shared contracts through governed HLD back-flow, then update S004. — User explicitly requires proper recovery for every failure. Preserve immutable decisions and audit evidence; no blind replay or overlapping uncertain native work. Offer safe retry, stop-and-recover, explicit non-redelivery disposition and fresh-session recovery when the prior native session cannot be proven safe. _(2026-12-11T05:42:55.766Z)_

## Citations

- **[[c1]]** `analyze-bundle` `s1.analyzeBundles[0]` — "Analyzer symbol/data-model/usage/text/test/file profiles located shared QaHostStore/QaProducerProof/QaContinuationItem, createChatPanelHost, createSessionQueueWorker and sessionQueueWait. Graph caller"
- **[[c2]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/HLD.md`
- **[[c3]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S001/BUILD.md`
- **[[c4]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S002/BUILD.md`
- **[[c5]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/BUILD.md`
- **[[c6]]** `code` `src/shared/chat-qa-state.ts:58`
- **[[c7]]** `code` `vscode-plugin/src/chat/chat-queue-store.ts:203`
- **[[c8]]** `code` `vscode-plugin/src/chat/chat-queue-setup.ts:103`
- **[[c9]]** `code` `vscode-plugin/src/extension.ts:969`
- **[[c10]]** `step-output` `s4`
- **[[c11]]** `step-output` `s5`
- **[[c12]]** `step-output` `s6`
- **[[c13]]** `step-output` `s7`
- **[[c14]]** `step-output` `s3`
- **[[c15]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/qualification.json`
