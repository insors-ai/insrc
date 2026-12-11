<!-- insrc:artifact LLD-dd79c32976299859-s4 -->

# LLD: STORY-dd79c32976299859-s4 — Continue the agent without overlapping queued chat

## Summary

**Epic:** `present-structured-q-chat`
**HLD base run:** `wf-1796968389640-ozf71d`
**HLD effective hash:** `09e21895a216...`
**Tracker:** [insors-ai/insrc#581](https://github.com/insors-ai/insrc/issues/581)

Connect saved structured questions to live agent delivery and the existing chat queue. Failed or uncertain delivery always offers supported recovery: status/Stop, explicit retry, skip and continue, restart the agent session, or recover in a separate chat. Recorded answers and queued text remain intact; recovery never grants tool/workflow approval or silently repeats uncertain work. Versioned storage and durable receipts make these choices survive reload and process loss.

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
11. [UX](#11-ux)
12. [References](#12-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`, `s3`

s1: consume sc1/sc2/sc5 unchanged: closed schemas, independent256KiB bounds, logical identity+hash, one unresolved, terminal immutability, resolution uniqueness, host-only admit/activate/delivery, bounded opt-in assistant transport and checkpoints. Qualified779/20 files; actual native CLI delivery explicitly deferred. s2: consume targeted sc3 and native widget/controller: group Submit/Reject/Cancel, owned read-only latch, one actual mutation tail through retry deadlines, immutable terminal and draft overlays/focus. Qualified967/29 files; no provider/storage production authoring. s3: consume sc4 file-capability, physical routing/retention, real fsync publication, immutable anchors and normal async restore; no get/save emulation or timestamp reconciliation. Final correction validates physical committed NDJSON prefix before read/save/mutate/repair, including orphan/torn-tail evidence preservation. Completed approved-with-override;1055/45-file qualification adc04f0a-eac1-41b4-aa57-bc470c89f5e0 on67a3590ae,88 frozen sources,17SIGKILL+15exception cases, p95 input29.6/tab35/hostack181.95ms. S004 must preserve all affected tests, committed-prefix fix, phase semantics, unknown-version refusal and full-session resolution uniqueness. All predecessors intentionally withhold production authoring and native dispatch; S004 adds operational integration, not alternative answer/UI/storage authority. Existing per-session queuev3 concurrency6 and independent tool permissions/workflow approvals remain authoritative. Compatibility marker alone is insufficient to fence pre-feature writers; native provider delivery, final cutover and old-writer quiescence are S004 obligations. No installed VSCodeGUI/physical-power-loss/exactly-once external execution claim is inherited. Approved HLD recovery revision6 is now the authority for S004: preserve v1 behavior as a compatibility lane, add closed v2 recovery semantics and explicit minimum-reader fencing, update the pure reference and physical validator consistently, extend targeted controls and requalify all touched consumers. These deliberate shared-contract implementation/migration deltas are now specified by the HLD, not invented inside S004. Existing S001-S003 approval/test evidence covers original frozen versions only; new qualification must prove the evolved code and retain historical evidence. No retroactive passing claim. The user's permanent-block option is rejected; every failed/uncertain/pending recovery state has supported status/stop/retry/skip/restart/cancel/fresh-chat routes.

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

**Rollout phase:** Phase D — delivery and recovery
**Consumes:** `sc1` (Versioned Q&A request and response vocabulary), `sc2` (Revisioned request aggregate and conditional mutation port), `sc3` (Targeted widget projection and action protocol), `sc4` (Persisted Q&A session capability and compatibility), `sc5` (Delivery intent and session queue barrier)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Pure schema/type vocabulary, deterministic validation/transitions, bounded assistant-envelope decoding and provider-neutral authoring instructions; legacy marker compatibility fixtures. No production question authoring is enabled until the full epic qualifies. Memory mutation binding establishes the consumer contract; physical durable storage and provider continuation are downstream. — owns `sc1`, `sc2`, `sc5`
- `s2`: Inline renderer, tab navigation, controls, requiredness/error/focus behavior, explicit group resolution and immutable summary; draft edit/ack reconciliation against the memory port. Its UI implementation and DOM helpers remain private. Production authoring remains gated pending durable storage and serial delivery. — owns `sc3`
- `s3`: File-backed conditional mutations, session head merging under lock, normal restore/rehydration, reference projections, stale-window conflicts, preserved unknown-version data and older-writer refusal. No CLI dispatch is implemented here. — owns `sc4`

## 3. Contract details

**Surface level:** internal

### 3.1 `createChatQueueStore`

```typescript
createChatQueueStore(deps: SessionQueueStoreDeps & { qaCapability?: 2 }): SessionQueueStore & { qa?: QaQueuePort }
```

**Parameters:**
- `deps: SessionQueueStoreDeps & { qaCapability?: 2 }` — Proposed optional Q&A-aware open; existing non-Q&A/session APIs retain their signatures. QaQueuePort is private to S004.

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
- Private recovery-control ownership, per-attempt receipts and transfer transactions do not expose internal work to ordinary message actions. All Q&A writers fence current execution and recovery generations.

### 3.2 `createSessionQueueWorker`

```typescript
createSessionQueueWorker(deps: SessionQueueWorkerDeps & { qa?: QaQueueCoordinator }): ChatQueueWorker
```

**Parameters:**
- `deps: SessionQueueWorkerDeps & { qa?: QaQueueCoordinator }` — Consume private queue/head reconciliation and actual provider runner; optional only before Q&A cutover. Coordinates explicit recovery, never releases execution occupancy because a view or recovery timer expired.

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
- Every unresolved failure remains observable/recoverable. Recovery controls have their own scoped token; they never grant another CLI slot until old execution exit is verified.

### 3.3 `sessionQueueWait`

```typescript
sessionQueueWait(row: QueuedMessage, snapshot: SessionQueueSnapshot): SessionQueueWait | 'qa-pending' | 'qa-delivery' | 'qa-recovery' | undefined
```

**Parameters:**
- `row: QueuedMessage` — Ordinary row
- `snapshot: SessionQueueSnapshot` — Proposed additive private Q&A gate observations from the same SQLite snapshot.

**Returns:** `SessionQueueWait | 'qa-pending' | 'qa-delivery' | 'qa-recovery' | undefined` — Explain outbox waits; actual admission repeats gate/capacity/FIFO checks inside the claim transaction.

**Errors:**
- `StoreUnavailable | StoreBusy` when Queue open/claim fails due to unsupported schema/capability or SQLite contention; no dispatch follows.
- `QaStorageRefused | QaPublicationUncertain` when sc4 refuses a proven no-write operation, or publication/process receipt cannot be confirmed; possible writes remain fenced.
- `QaMutationResult` when The consumed mutation port returns an explicit stale/invalid/not-owner/storage/unsupported refusal rather than an accepted revision.

**Preconditions:**
- Never use a stale snapshot as dispatch authority.

**Postconditions:**
- Preserve existing wait explanations; Q&A waiting uses a targeted status observation, not fabricated approval or selection.
- Explain temporary Q&A/recovery waits without disabling the composer; admission authority stays in the claim transaction.

### 3.4 `createChatPanelHost`

```typescript
createChatPanelHost(deps: ChatPanelHostDeps & { qaAdmission?: QaAdmissionCapability }): ChatPanelHost
```

**Parameters:**
- `deps: ChatPanelHostDeps & { qaAdmission?: QaAdmissionCapability }` — Host-injected Q&A capability bound to current queue claim, canonical repo/session, provider/native session and qualified runtime. Recovery controls are QaRecoveryControl intents bound to a view target and expected revision. Status and Stop do not grant permission to resend.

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
- Keep composer/local text/outbox and recovery controls available through storage/provider/ownership failures. A supported recovery into a fresh chat is explicit, scoped and preserves the source audit.

### 3.5 `QaHostStore`

```typescript
QaHostStore.commitHost(command: QaHostMutation | QaRecoveryCommit): Promise<QaMutationResult>
```

**Parameters:**
- `command: QaHostMutation | QaRecoveryCommit` — Consume approved conditional normal mutations or dedicated human-authorized recovery commit. Proof/authorization IDs are host-created and checked against a live scoped registry.

**Returns:** `Promise<QaMutationResult>` — Persist canonical preparing/pending and ready->launch-intent->running->completed or blocked transitions through the existing port.

**Errors:**
- `StoreUnavailable | StoreBusy` when Queue open/claim fails due to unsupported schema/capability or SQLite contention; no dispatch follows.
- `QaStorageRefused | QaPublicationUncertain` when sc4 refuses a proven no-write operation, or publication/process receipt cannot be confirmed; possible writes remain fenced.
- `QaMutationResult` when The consumed mutation port returns an explicit stale/invalid/not-owner/storage/unsupported refusal rather than an accepted revision.

**Preconditions:**
- sc1/sc2 validation, fresh revision and exact identity/hash; file lock and current ownership verified by sc4.
- V2 writable canonical capability before any recovery mutation. Empty/missing PID or old heartbeat is not process-exit proof; the independently validated proof must match the fenced prior execution.

**Postconditions:**
- User terminal response never changes; delivery token is current epoch plus private context validation, not model identity.
- Normal delivery-transition cannot leave blocked; only a valid recovery commit may authorize a fresh attempt or skipped disposition, and must atomically append the canonical recovery event.
- Retry of the same recoveryId returns its recorded result without a second attempt; conflict/stale proofs refuse. Original terminal response/hash/resolutionId never change.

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

### 3.7 `createQaFileBinding`

```typescript
createQaFileBinding(deps: QaFileBindingDeps & { writerVersion?: 1 | 2; verifiesRecoveryProof?: (proof: QaRecoveryProof) => boolean }): QaFileBinding
```

**Parameters:**
- `deps: QaFileBindingDeps & { writerVersion?: 1 | 2; verifiesRecoveryProof?: (proof: QaRecoveryProof) => boolean }` — Proposed additive approved-HLD recovery/version integration; legacy default1 remains explicit and refuses recovery, production v2 requires protected queue+proof capability.

**Returns:** `QaFileBinding` — One storage-owned conditional port decodes strict v1/v2, migrates losslessly when required and commits recovery plus state atomically.

**Errors:**
- `QaStorageRefused` when Proven no-write storage/unsupported/not-owner refusal.
- `QaPublicationUncertain` when Possible canonical publication has not been durably confirmed.

**Preconditions:**
- Pinned root, physical lock, exact committed-prefix integrity, native file/dir synchronization and independently checked current owner/generation.

**Postconditions:**
- No get/save emulation, bare callback trust or direct cloud/provider calls.
- Legacy v1 operations retain their semantics; new recovery state cannot be stored under v1 metadata.

## 4. Data model changes

### 4.1 `Qa producer/session gate (private schema4 row)` — new

One repo/session owns0..1 active gate; gate references exactly one originating turn and its lease epoch/provider-binding digest. Private stage is producer|pending|delivery|needs-attention|recovering; producer exists durably BEFORE granting request.qa or spawning, so producer exit cannot leave an eligibility gap. A candidate request is at most one validated <=256KiB immutable staging payload, with identity/hash and source cursor/native binding; it has no draft, admission or provider authority. If the origin emits no valid group and successful terminal+exit is proven, remove reservation before releasing its lease. A valid candidate remains staged across reload until trusted terminal+process proof lets sc2 admit preparing then activate; install pending gate before ending original queue work. Conflicting second candidate or unresolved source/process evidence retains a recoverable needs-attention gate. Head/sc4 remains final authority; reconcile never constructs a request merely from a reference, browser command or gate row. Proposed methods on private QaQueuePort: reserveProducer(token,binding), stageCandidate(token,candidate), reconcile(token,headObservation), claimContinuation(key,claim), attachReceipt(token,receipt), settle(token,evidence). All writes epoch/CAS scoped. Missing/unknown head for an existing gate is blocked, never empty. A stale projection cannot clear a newer gate. Every producer/candidate error supports discard/cancel, owned Stop/status and fresh-chat recovery; a valid pending record keeps normal Cancel. A no-terminal invalid candidate can be discarded after safe producer proof without manufacturing a canonical question. There is no permanent failure endpoint.

```
qa_gates PRIMARY KEY(session_id); origin_turn_id, producer_epoch, provider_binding_hash, stage, identity_json?, candidate_json?, candidate_hash?, resolution_id?, updated_at. CHECK constraints and closed parsing; no freeform answer log.
```

**Call sites:**
- `vscode-plugin/src/chat/chat-queue-store.ts`
- `vscode-plugin/src/chat/chat-queue-worker.ts`
- `vscode-plugin/src/chat/chat-panel.ts`

### 4.2 `Private unique continuation and immutable origin binding` — new

A resolved QaRecord owns exactly one logical outcome identified by full identity + resolutionId. It maps0..1 to qa_continuations via deterministic SHA256 of the canonical tuple (repoKey,sessionId,originTurnId,requestId,requestHash,resolutionId). Internal table stores metadata/receipt only, not another editable answer copy; QaContinuationItem.response is assembled from the fresh canonical terminal after hash/id verification. Bind provider family, nativeSessionId, original turn/cursor and applicable run config/permission ceiling from host-owned producer evidence, never from mutable current chat controls. Canonical request owns no native provider handle; preserve binding in gate/origin metadata until delivery and recovery retention finish. Unique key+resolutionId and session ensure idempotent reconcile; conflict in identity/hash/binding quarantines. Queue receipts retained through head completion and any uncertain recovery; deletion follows session's safe canonical retention, not user outbox dismiss. An internal row is not counted against the ordinary500-message limit so a full user outbox cannot strand an accepted decision. Internal active rows limited to one current delivery per session; historic completed receipts compact only when canonical completion and all children are verified. A completed head can repair a stale queue row without relaunch; missing row for ready head recreates same key. Keep the logical outcome key stable across recovery. Each explicitly authorized retry/restart owns a new unique attemptId and immutable attempt receipt under that root key. Old attempts/receipts remain auditable; they never become another response or ordinary user row. Only the canonical current attempt/recovery generation is eligible. A skipped canonical disposition repairs old queue metadata without any provider call.

```
qa_continuations PRIMARY KEY(key), UNIQUE(session_id,resolution_id); identity_json, origin_binding_json, response_hash, attempt_id?, continuation_turn_id?, claim_epoch?, launch_stage, process_receipt_json?, completion_receipt_json?. No generic user-message actions. qa_attempts PRIMARY KEY(outcome_key,attempt_id), immutable dispatch/native/binding/result receipt hashes; recoveryId unique per source identity. No coalescing two distinct authorized attempts into the original receipt.
```

**Call sites:**
- `vscode-plugin/src/chat/chat-queue-store.ts`
- `vscode-plugin/src/chat/chat-queue-worker.ts`
- `vscode-plugin/src/chat/chat-panel.ts`
- `vscode-plugin/src/chat/cli-adapter.ts`

### 4.3 `Session lease and transactional eligibility` — field-add

Retain one active lease per session and repository capacity6. Proposed schema4 lease discriminant names ordinary message seq OR internal continuation key (exclusive CHECK), with epoch/window owner/start identity as today. Claim is one BEGIN IMMEDIATE transaction that checks schema4 writer capability, session gate, active lease, capacity and ordinary FIFO. A pending/blocked gate refuses all ordinary claims, including queued retries/review-pane messages. A resolved ready/delivery gate selects its matching internal continuation before ordinary rows even if they have smaller seq; unrelated sessions retain their existing ordering/fairness. A producer reservation belongs to the current ordinary lease; it is not an extra slot. Release original lease only after durable no-request clearance or installed pending gate. Same session locks remain the final OS process barrier; worker must not invoke timeout takeover/kill to bypass unresolved Q&A. Queue/file lock order: claim/reserve in short SQLite transaction, release DB transaction, call sc4 locked mutation, then CAS-reconcile SQLite under retained logical lease; NEVER hold SQLite transaction across await/provider/fsync or file lock and never nest SQLite under file lock. Any crash in the gap leaves a durable gate; ordinary eligibility does not depend on in-memory state or periodic poll freshness. Recovery-control ownership is separate from execution occupancy: acquire a durable per-session control token to fence future dispatch/mutation callbacks before inspecting/stopping prior work. Fencing an old execution epoch does not delete its live-process lease or refund capacity. Same-host handoff, dead-owner reclaim, cross-window command routing and control-owner recovery all use current scope/epoch and positive owner/process observations. Only actual exit/no-child proof allows a same-session new execution slot. Unknown/live work retains occupancy while status/stop/independent fresh-chat recovery stays available.

```
session_leases retains session_id PK and epoch; extend referenced work discriminator for internal deliveries. Existing QueuedMessage/new user enqueue APIs stay unchanged. Snapshot may carry validated private gate metadata for outbox explanation only.
```

**Call sites:**
- `vscode-plugin/src/chat/chat-queue-store.ts`
- `vscode-plugin/src/chat/chat-queue-worker.ts`
- `vscode-plugin/src/chat/chat-queue-setup.ts`
- `vscode-plugin/src/chat/chat-panel.ts`

### 4.4 `Launch/process/completion receipts and reconciliation protocol` — new

Resolution saves terminal+ready atomically in sc4; existing pending gate remains continuously closed. Reconciler validates head then upserts the unique internal row and delivery gate. Under an owned internal lease, persist sc2 launch-intent(attemptId) BEFORE any launch, then a durable queue launch reservation. shouldSpawn rechecks lease epoch, origin/provider binding and exact launch identity immediately before the adapter spawns. onSpawn records pid/start/continuationTurnId plus session-output cursor; commit sc2 running only after durable receipt. If receipt persistence fails after spawn, retain process owner and barrier, never release claim or retry another prompt. A success needs correlated done(ok=true,replayUnsafe!=true), matching native session and positive exit for all relevant child/follow-up chains; then commit sc2 completed before clearing its matching gate/retiring receipt and finishing lease. Crash before any spawn can reuse identical attempt only with positive no-child proof covering the entire prior owner lifetime, not merely absent PID/receipt. Launch-intent alone after host death is ambiguous and blocks: no receipt is NOT proof of no spawn. Existing output marker/cursor plus verified process observation may reconstruct receipt/terminal evidence; reader attach never reissues input. running + live child reattaches observer, keeps lease and blocks ordinary work; running + dead child without complete terminal proof -> blocked(delivery-unknown). Completed head clears stale queue state without dispatch. On new Q&A in a successful continuation, keep same lease while complete old delivery and install/admit the new producer/pending gate; CAS clearing old resolution must not erase a newer gate. Cross-store crash reconciliation is monotonic and conservative; no exactly-once external acceptance claim. Add recoveryId/current attempt checks at every publication, process receipt and cleanup. A recovery deadline does not end the actual command; observers reconcile the same operation. Skip is a deliberate non-delivery terminal, not successful completion; queue cleanup accepts only canonical completed OR explicit skipped matching current outcome and recovery receipt, plus old process exit proof. A new Q&A gate always wins over an old attempt's late clear callback.

**Call sites:**
- `vscode-plugin/src/chat/chat-queue-worker.ts`
- `vscode-plugin/src/chat/chat-queue-store.ts`
- `vscode-plugin/src/chat/chat-panel.ts`
- `vscode-plugin/src/chat/cli-adapter.ts`

### 4.5 `Protected Q&A-aware cutover, capability and durability` — invariant-change

Current production uses schema3; add protected schema4, not another v2->v3 migration. Before first authoring, take exclusive repo cutover ownership, verify old presence owners, every v3 session lease owner+CLI, recorded per-session process locks/live checkpoints and all captured physical head writers are positively departed. No heartbeat expiry, missing PID start-time, unknown EPERM or empty registry is proof; old host may still write files after SQLite is fenced. Host registration/compatibility inventory coverage is mandatory; if coverage is incomplete require an explicit controlled cold-start maintenance procedure that produces process/lock departure evidence, otherwise disable Q&A and do not claim quiescence. Current upgrader's own new process is exempt only after proving it owns no pre-cutover work; unrelated repos/processes are never killed. Backup via verified SQLite snapshot, preserve ordinary rows/order/retries/window metadata and all sc4 head/rows bytes; sync backup/new DB and parent dirs as qualified. Install v4 writer-function triggers on messages/presence/meta/session_leases/gates/continuations in one transaction, register function only on qualified connections, reject unknown/newer schema, use FULL synchronization on all Q&A-capable writers. An already-open v3 connection must fail DML despite owning v3 function. Persist capability generation and minimum writer before admitting new hosts; migration interrupted => reopen verify completed schema/triggers or refuse, never delete backup to auto-downgrade. After any Q&A admission rollback requires supported export/recovery and verified no live intent/children; never strip qaState or remove gates to force ordinary sends. Runtime authoring requires current schema4 generation+sc4 supported/writable+origin lease+native qualification for exact installed provider binary/version. Capability loss disables new authoring, preserves existing pending/terminal state and blocks unsafe delivery. Approved storage evolution: QaSessionStateV2 uses version2/minimumQaReader2, the same records and an append-only recoveryEvents ledger in the canonical head. New production admissions use v2 only after schema4/provider/sc4 readiness; legacy no-Q&A sessions remain unchanged. Strict v1 decode rejects v2-only skipped/recovery data even on an upgraded reader. On a current V1 Q&A head, migrate under the same physical lock and exact source bytes: preserve all request/draft/terminal hashes, revision semantics, transcript rows and unrelated fields, initialize recoveryEvents empty, publish v2 durably, then perform the requested conditional recovery using the migrated current record. CAS retries are idempotent; never migrate future/unknown/damaged/ambiguous roots. All generic save/replay/retention wrappers must preserve the v2 ledger just as they protect qaState today. Minimum-reader2 fences existing S003 readers; older prefeature writers still require the separate positive cutover proof. Do not claim S001-S003 frozen evidence covers these new source changes.

**Call sites:**
- `vscode-plugin/src/chat/chat-queue-store.ts`
- `vscode-plugin/src/chat/chat-queue-setup.ts`
- `vscode-plugin/src/chat/chat-queue-worker.ts`
- `vscode-plugin/src/extension.ts`

### 4.6 `Canonical recovery intent, proof and event` — new

Consume approved QaRecoveryRequest/QaRecoveryCommit/QaRecoveryEvent. The client sends only identity, expectedRevision, viewGeneration, recoveryId, action and applicable resolution/attempt IDs. The host rejects getters/unknown fields/oversized controls and validates the current view/target, exact source record, terminal immutability and current recovery/control generation. It creates an opaque authorizationId tied to that command, queue owner, prior process receipt/proof and chosen binding; browser/model values never supply authoritative proof. Status is read-only; Stop stores actual process-control evidence and does not authorize redelivery; fresh-chat transfer has its own queue receipt and does not rewrite an uncertain source head. Delivery-changing requests append one canonical event and resulting state in the same sc4 publication. A repeated identical recoveryId is idempotent; mismatched action/identity/response/binding or stale callback refuses. Migration/version changes alone cannot alter accepted answers. If head publication is uncertain retain actual serial work/ownership and reconcile same recoveryId before allowing a changed recovery action. Audit contains identity hashes/actions/attempt IDs/proof references and time, never answer bodies in logs.

```
QaSessionStateV2 { version:2; minimumQaReader:2; records; recoveryEvents }. Events bind recoveryId + full identity/hash + action + resolutionId/priorAttemptId/nextAttemptId/bindingHash as applicable. Canonical event and delivery state are one revision; prior terminal stays byte/hash identical.
```

**Call sites:**
- `src/shared/chat-qa.ts`
- `src/shared/chat-qa-state.ts`
- `vscode-plugin/src/chat/qa-session-store.ts`
- `vscode-plugin/src/chat/qa-session-state.ts`
- `vscode-plugin/src/chat/session-file-store.ts`
- `vscode-plugin/src/chat/qa-session-guards.ts`

### 4.7 `Recovery action policy and native execution` — new

Action matrix: (1) check-status reads current canonical/queue/actual process state, never writes a new attempt or cancels a timed-out operation. (2) stop-and-recover signals only the scope-verified PID/start/process group through existing verified-stop hooks; it retains execution occupancy until proof, then offers an explicit disposition instead of automatically resending. (3) retry-delivery, after verified prior exit/no-child and explicit human confirmation for any earlier acceptance ambiguity, appends event and sets a distinct launch-intent attempt for the identical immutable QaResponseV1/resolutionId. (4) skip-delivery requires the same safe process proof, publishes skipped(resolutionId,recoveryId,at) and never changes the original user outcome or claims Delivered; then current matching gate can clear without a provider call. (5) restart-session requires verified old exit, an explicit new native context/binding and a new audited attempt; preserve chat/history and accepted response, use only explicit current config within the permission ceiling, never silently resume/retarget another old handle or inherit a tool grant. (6) cancel-request applies only before a terminal exists: pending can use normal Cancel; stalled canonical preparing/blocked requests use the approved host recovery path after producer proof. Publish one cancelled terminal plus its delivery intent or explicit non-delivery disposition; an invalid staging candidate can be discarded without inventing canonical state. (7) recover-new-chat is always offered when same-session proof is unavailable; it uses an independent destination session/native scope, retains/quarantines original uncertain work and never starts another turn in that old native session. No action relies on heartbeat expiry, absent receipt or unverified PID. Recovery failure preserves text and offers current status/stop/retry/alternative controls, not manual file editing.

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts`
- `vscode-plugin/src/chat/chat-queue-worker.ts`
- `vscode-plugin/src/chat/chat-queue-store.ts`
- `vscode-plugin/src/chat/cli-adapter.ts`
- `vscode-plugin/src/chat/session-lock.ts`
- `vscode-plugin/src/chat/turn-lifecycle.ts`
- `vscode-plugin/src/chat/qa-session-store.ts`

### 4.8 `Recovery control work and immutable proof receipts` — new

Private schema4 qa_recovery_controls stores recoveryId, source identity/outcome, expected revision/attempt, action, control epoch/owner, current phase, operation receipt and proposed binding hash. One current control operation per source target; duplicate UI retries across notification deadlines share that actual work. Execution leases/process occupancy stay separate. Current live owner handles forwarded recovery controls; a dead owner can be reclaimed only with positive identity proof. On an explicit supported ownership handoff, fence older dispatch/publication generations but retain the old process receipt/occupancy until departure. All new S004 writers check this fence. Restore reads actual operation state and proves owner/child status before reclaiming; no timeout clears ownership or repeats an external effect. Recovery from a half-written queue/head state is a monotonic receipt/CAS reconciliation, not an ordinary message resend. Keep append-only prior-attempt receipts until canonical/audit retention safely permits cleanup. Queue/control unavailable => show local copy/export/retry/independent-chat options; never claim recovery was saved.

```
qa_recovery_controls keyed by(source identity,recoveryId), current-control uniqueness per source; durable action/expectedRevision/attempt/controlEpoch/phase/receipt fields. qa_attempts retains actual process identity and dispatch/completion evidence per attempt. Control phases checking/stopping/saving/failed/settled explain recovery, not permission to dispatch.
```

**Call sites:**
- `vscode-plugin/src/chat/chat-queue-store.ts`
- `vscode-plugin/src/chat/chat-queue-worker.ts`
- `vscode-plugin/src/chat/chat-panel.ts`
- `vscode-plugin/src/chat/qa-session-store.ts`

### 4.9 `Idempotent recovery into a fresh chat and attachment custody` — new

The explicit recover-new-chat control creates a separate destination chat/native identity and an auditable source link; it never resumes the uncertain source native handle. Ask which never-started source queue messages to move, and preserve their original order. First persist a unique recovery-transfer reservation/destination ID and pin both sessions; create and durably synchronize the destination head. Copy selected attachment bytes into the destination's own attachment directory before queue publication: validate source AttachmentRef id/path against the owned source directory, reject symlink/path escapes and bound actual bytes, retain original name/type/content, then synchronize copied files and directory ancestry. Reuse existing AttachmentStore bounded-copy APIs where safe; do not leave destination transcript references pointing into a source directory that eviction/removeSession can delete. Persist copy mapping/receipts; an unrecorded owned partial copy is an orphan, not authority to remove source data. After all destination prerequisites are durable, one SQLite transaction rechecks each selected source row is queued with no prior execution/claim, inserts new destination turn rows under recoveryId/source-key uniqueness, records transfer receipt and removes only those source rows. Any changed/processing/unknown/failed row refuses transfer; no running work moves. New head/files before transaction are staged non-dispatchable orphans; transaction without confirmed files is forbidden. Crash/retry returns the same destination/receipt, not another copy or duplicate user turn. Switch view only after receipt confirmation. Unselected/newly typed source messages remain visible in source outbox. Destination IDs/receipts are repo-scoped; current UI selection does not grant cross-repo movement. Pins protect staged files and both sessions until durable completion or confirmed owned cleanup; source files/old raw head remain preserved, and completed destination messages own their attachment copies.

```
qa_transfers(recoveryId PK,sourceSessionId,destinationSessionId,selectedSourceKeys,stage,copyMapping,receipt); UNIQUE(recoveryId,sourceMessageKey) for destination inserts. No queued-message origin/attachments are silently dropped. Lifecycle retention considers staged transfer pins, then normal destination queue/transcript ownership.
```

**Call sites:**
- `vscode-plugin/src/chat/chat-queue-store.ts`
- `vscode-plugin/src/chat/chat-queue-worker.ts`
- `vscode-plugin/src/chat/chat-panel.ts`
- `vscode-plugin/src/chat/attachment-store.ts`
- `vscode-plugin/src/extension.ts`
- `vscode-plugin/src/chat/session-store.ts`

### 4.10 `Recovery UI projections and action availability` — field-add

Consume approved QaRecoveryControl, QaRecoverAction and QaRecoveryStateMessage beside existing qa-state/qa-ack. Keep answer editing permanently read-only after a terminal; recovery operates on delivery, not reopening answers. Distinguish the two protocols: observational check-status/stop/new-chat controls do not call a delivery-changing commit; retry/skip/restart/cancel map to dedicated QaRecoveryCommit after host proof. No model envelope can invoke them. Recovery messages carry full target/viewGeneration and expected record revision; stale projections cannot reopen answer editing, change a newer operation or suppress an actionable error. Each recovery failure has explanatory text plus available status/Stop/retry/skip/restart/new-chat routes derived from actual safe state. Keep composer and queue visible/sendable, local failed edits retained and normal group controls/icons unchanged. Recovery row is icon-only, monochrome and theme-inheriting, with tooltips/accessible names/focus, and explicit confirmation describing possible duplicate external effects before retrying an uncertain outcome. Skip is labelled delivery skipped, never Delivered or cancelled answer. Stop/checking status cannot present a timeout as success. Browser reload can restore ongoing recovery progress without resending input; old S002 client answer readonly latch does not disable the separate recovery control row. Corrupt source storage offers copy/export and a fresh independently stored session instead of allowing unsafe writes or hiding the failure.

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts`
- `vscode-plugin/src/chat/qa-widget-protocol.ts`
- `vscode-plugin/src/chat/qa-widget-controller.ts`
- `vscode-plugin/src/chat/qa-widget-client.ts`
- `vscode-plugin/src/chat/qa-widget-renderer.ts`
- `vscode-plugin/src/chat/qa-session-history.ts`

## 5. Diagrams

- [ER model](./er-model.html)
- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc1` | consumes | Use unchanged schema/canonical hash and independent component bounds. Outcome encoding is fixed host-owned instructions plus canonical QaResponseV1 data; prose is not a permission/command channel. |
| `sc2` | consumes | Consume the revised HLD normal and dedicated recovery host commits. Ordinary transitions still cannot escape blocked; explicit scoped recovery with host proof/CAS can create a distinct attempt or skipped disposition. Same recoveryId coalesces across retries; accepted terminal remains immutable. Pure reference and durable implementations must implement the same approved semantics and be requalified. |
| `sc3` | consumes | Consume existing answer/action/ack and newly approved targeted recovery controls/status. Separate readonly accepted answers from actionable delivery recovery; preserve read-only latches, composition, focus, exact retry semantics and icon-only theme UX. No permanent error screen or browser-granted host authority. |
| `sc4` | consumes | Use version-aware pinned sc4 binding. Production recovery writes require version2/minReader2 with canonical recovery event and state in one publication. Explicit strict v1 migration preserves all data and committed-prefix protection; old writers refuse rather than drop recovery metadata. Generic saves/replay/retention and wrappers preserve v2 state. This approved compatibility evolution is requalified in S004. |
| `sc5` | consumes | Logical outcome key remains unique; authorized recovery creates distinct audited attempts and explicit skipped disposition. Per-session gates/claims, separate recovery control, native process receipts and transfer receipts prevent automatic duplicate/overlapping work. Safe completed/skipped current outcome permits queue continuation; unknown work retains proof/occupancy while recovery remains available. |

## 7. Error paths

**Error cases**

- **Older/unverifiable writers during protected v3->v4 cutover** (recoverable)
  - Detection: Migration inventories presence, every session lease, native CLI identity and per-session live checkpoints/locks; positive processDeparted proof is missing, permissions deny observation, registration coverage is incomplete or a source changes across the exclusive snapshot.
  - Response: Refuse Q&A capability before any producer flag; retain queue/head bytes and backup. Require supported cold-start evidence; do not kill unrelated sessions or infer departure from stale heartbeats. Before the first Q&A/cutover, ordinary schema3 chat may continue when no Q&A data exists; show the concrete upgrade/reload action instead of unnecessarily disabling unrelated chat.
  - User impact: Ordinary pre-cutover operation may remain available only when no Q&A data/cutover has begun; otherwise chat fails closed with a precise upgrade notice.
- **A pre-Q&A v3 connection attempts to dispatch despite new schema** (recoverable)
  - Detection: A real already-open v3 connection hits a v4 writer-function trigger or newer-schema open check; old active processes were required to depart before migration.
  - Response: SQLite rejects every protected mutation, including meta/presence/lease tables. No v3 fallback. Cross-process qualification must demonstrate both connection fencing and actual old-process quiescence.
  - User impact: Reload/update older windows; saved questions are not overwritten or bypassed.
- **Candidate source or native session binding is invalid** (recoverable)
  - Detection: Candidate identity/hash differs from bounded staging payload, source turn/cursor/nativeSessionId does not match host receipt, parser reports conflicting groups, or terminal/exit proof is absent.
  - Response: No canonical activation; gate remains blocked on unverifiable producing work. A merely malformed request with no valid candidate may finish as diagnostic only after clean terminal+exit. Replay cannot create admission authority. Stalled/invalid requests expose status, owned Stop, cancellation/discard or new-chat recovery; they do not remain a dead-end nonactionable card.
  - User impact: Questions may show Preparing/unavailable; no editable group or overlapping same-session dispatch.
- **Storage/head corruption or unsupported sc4 capability** (recoverable)
  - Detection: sc4 inspect/read refuses unknown version, duplicate/conflicting records, missing/damaged committed rows, root ambiguity, Git-protection loss or inability to sync; existing gate/head presence prevents absence fallback.
  - Response: Leave physical evidence untouched; do not clear gate or enqueue from transcript snapshots. Definitive no-write and uncertain publication remain distinct; reconcile retries actual settled operations under current owner. Keep composer text and copy/export/retry/reopen/fresh-chat controls visible. Never overwrite damaged source data or use unsupported recovery metadata as canonical authority.
  - User impact: Saved and unsaved data remains inspectable/recoverable; supported in-product recovery is available while unsafe automatic dispatch is paused.
- **Head-to-SQLite crash or uniqueness conflict** (recoverable)
  - Detection: Reconciliation sees terminal ready without internal row, an internal row with mismatched immutable hash/binding, stale launch metadata, or completed head with leftover gate.
  - Response: Upsert same key only from canonical matching terminal; CAS removes only proven obsolete completed metadata. Quarantine conflicting payloads. Never fabricate an empty head or second resolution.
  - User impact: Accepted decisions survive restart and cannot be replaced or sent twice because of ordinary queue retries.
- **Spawn boundary becomes uncertain** (recoverable)
  - Detection: Persisted launch-intent/reservation exists but the previous owner died without complete no-child proof, or onSpawn/process receipt persistence failed after possible spawn.
  - Response: Retain claim/process ownership, fence ordinary messages and retry only receipt/status writes. Reattach output if correlated. Persist blocked(delivery-unknown) when exact dispatch/completion cannot be proven. No automatic second prompt and no blind ordinary retry.
  - User impact: Show delivery needs attention with scoped status/Stop and explicit retry, skip, restart or independent-chat recovery. Preserve the accepted decision; never an unresolvable blocked screen.
- **Producer/continuation process terminal and exit disagree** (recoverable)
  - Detection: Result event arrives without actual exit, exit arrives without a trustworthy complete terminal, native session mismatch or replayUnsafe=true; background permission follow-up chain remains unresolved.
  - Response: Keep session lease until all relevant process exits settle; no timeout means delivered. Failed pre-spawn work reuses identical attempt only with positive no-child proof; observed post-spawn failure becomes blocked(failed/unknown).
  - User impact: Keep recovery controls and composer available. A stop/status timeout reports the still-owned operation and offers safe alternatives; it is not delivery success or request cancellation.
- **Current owner/view/provider capability changes while work awaits** (recoverable)
  - Detection: Fresh epoch/current-view checks fail, installed CLI capability differs from qualification, current chat controls changed after origin or provider no longer available.
  - Response: Recheck before file publication and shouldSpawn; refuse stale owner; preserve fixed origin binding. Different current provider/model/session never retargets an old outcome. Old view cannot recover delivery.
  - User impact: No cross-session/provider continuation; supported current owner can reconcile without changing user answers.
- **Queue write is busy, full user outbox or persistence fails** (recoverable)
  - Detection: BEGIN IMMEDIATE returns StoreBusy/disk failure or ordinary enqueue reaches500; internal continuation write and durable completion have independent failure evidence.
  - Response: Retry queue bookkeeping with bounded scheduled backoff; do not retry external action. Internal metadata is not refused solely because ordinary outbox is full. Failed completion/cleanup keeps gate closed until canonical completed is proven and CAS cleanup succeeds.
  - User impact: Ordinary sends report existing enqueue refusal; an already accepted Q&A outcome is not lost.
- **Malformed, forged or stale recovery control** (recoverable)
  - Detection: Closed recovery-control parsing rejects unknown fields/action/status, invalid target/recoveryId, mismatched view/revision/resolution/attempt or payload over32KiB UTF-8. ID bounds match existing1024-code-point identities/256-character operation IDs; status text is bounded to8192characters and actions are a bounded closed enum.
  - Response: Never accept client proof/ownership tokens. Refresh current canonical recovery state; status/Stop/new-chat escape remains available under current valid target. No tool/workflow approval method is invoked.
  - User impact: A stale view cannot cancel, resend, skip or move another request. Explain the refusal and show the current action state.
- **Two windows choose conflicting recovery actions** (recoverable)
  - Detection: Private control uniqueness/CAS or canonical event lookup finds a current different recoveryId/action, prior generation or conflicting reuse of an ID across source identities.
  - Response: One actual operation owns the control fence; repeated identical command coalesces, conflicting stale command refreshes state. Do not release execution occupancy, duplicate a prompt or overwrite a prior accepted terminal.
  - User impact: Show which recovery is in progress and retain useful status/alternative controls without falsely accepting both actions.
- **Stop cannot prove the prior process ended** (recoverable)
  - Detection: Verified-stop returns false, process observation is alive/unknown/reused without valid proof, or owner cannot be safely reached/reclaimed.
  - Response: Keep old execution occupancy and evidence; no same-native-session new turn. Offer current status/Stop retry and explicitly separate recover-new-chat action. Do not signal an unrelated/reused PID or silently steal a live owner.
  - User impact: User can recover into an independent chat while original work remains quarantined and auditable; there is no permanent UI dead-end.
- **Recovery commit succeeds but acknowledgement or queue reconciliation is lost** (recoverable)
  - Detection: Canonical v2 event/recoveryId and resulting attempt/skipped state exist while control/queue receipt is missing or an old view still shows saving.
  - Response: Read/verify the same canonical event and idempotently reconcile its queue generation; return original result. No second prompt, response mutation or duplicate skipped event. Late old callbacks are fenced.
  - User impact: Reload/status restores the acknowledged or uncertain recovery correctly; local text remains retained until confirmed.
- **V1 migration or generic save might lose recovery metadata** (recoverable)
  - Detection: A v1 writer encounters v2/minimumQaReader2; v2-only skipped/event fields appear under v1 metadata; a generic save supplies absent/lower/equal-conflicting canonical state; or locked migration bytes changed.
  - Response: Refuse unsupported/forged state. Preserve source/transcript/raw evidence, losslessly migrate only strict supported v1 under the physical lock, and protect v2 ledger/current delivery during every generic metadata/replay/retention operation. Post-rename doubt stays uncertainty.
  - User impact: No old window can erase the recovery audit or revive a pending answer. Recovery has retry/copy/fresh-session alternatives if storage cannot safely migrate.
- **Fresh-chat transfer source work changes while files copy** (recoverable)
  - Detection: The final transaction finds any selected row missing, claimed/processing, previously started, altered attachment digest/reference or a different transfer destination/receipt.
  - Response: Refuse that transfer atomically; original queue rows remain. Do not move executing/unknown work. Retain staged destination/copies under an owned pin until confirmed cleanup; retry of the same recoveryId uses the same destination/receipt.
  - User impact: Explain which messages were not moved; no lost or double-executed message. User can choose current eligible rows or open a fresh chat without moving them.
- **Attachment copy/transfer publication fails or source storage is unsafe** (recoverable)
  - Detection: Actual source-path validation/bounded read rejects escapes/symlinks, copy/fsync fails, staged destination head/file digest is incomplete, or queue commit is uncertain.
  - Response: No queue transfer before destination bytes/head are durable. Pin source and destination; reconcile exact transfer receipt after uncertainty. Never leave destination refs pointing into a deletable source directory, delete source data early or fabricate verified history from a corrupt head.
  - User impact: Original messages/attachments remain available; retry/export/new chat without transfer stays supported.
- **Recovery itself fails repeatedly or the queue/database is unavailable** (recoverable)
  - Detection: Actual storage/provider/control retry budget is exhausted, SQLite cannot read/commit current receipts or the current actor remains alive beyond a notification deadline.
  - Response: Show bounded factual failure and safe actions; retain ongoing actual operations without blind restart. Provide status/Stop when proofs are available, copy/export and retry/reopen/verified recovery into a fresh session. A no-Q&A pre-cutover failure must not needlessly disable legacy chat. Never claim a saved decision/recovery or transferred queue item without durable proof.
  - User impact: Every failure state has an actionable recovery route and preserved text/history; the user is not sent to edit internal files or left on a permanent blocked screen.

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
| Retry delivery, Skip delivery and Restart are clicked after an already accepted answer. | Each is an explicit delivery-changing recovery, not a new group resolution. Terminal response/hash/resolutionId remains identical; only attempt/disposition plus audit changes. |
| Status or Stop is clicked repeatedly while another recovery operation outlives UI deadlines. | Read/check the same actual operation; Stop never authorizes resend. RecoveryId, scope and control generation coalesce duplicate work; composer and independent-chat escape remain usable. |
| An old worker posts success after a new recovery or new Q&A gate exists. | Fresh attempt/epoch/recovery/revision checks prevent clearing the newer gate or presenting a stale Delivered status. |
| A recovery transfer includes attachments and later deletes/evicts the original session. | Destination uses its own synchronized attachment copies; transfer pins protect staging and no destination message retains a dangling source path. |
| The user chooses Skip delivery while the provider is unavailable. | After safe process proof, skipped commits without a provider call, preserves the original decision and permits queued chat according to existing provider availability. It never claims the response was delivered. |
| The pending request has no terminal; the user chooses Cancel request. | Publish one distinct cancelled outcome or explicitly discard invalid staging after safety proof. Never overwrite a previously submitted/rejected/cancelled response. |

**Invariants to preserve**

- s1 analyzeBundles[0] plus direct source checks: canonical sc1/sc2/sc5 schemas, unique resolution IDs, scoped identity/hash and immutable terminal outcomes; only private host proof/tokens authorize admission/delivery. [[c1]]
- s1 analyzeBundles[0]: existing session queuev3 already has epoch-fenced per-session leases and capacity6; ordinary FIFO and cross-session scope cannot become a global Q&A lock. [[c1]]
- s1 epicImpact s2: actual-work retry serialization, read-only latching, explicit group actions, dirty overlays and focus/tab behavior remain the existing sc3 contract. [[c1]]
- s1 epicImpact s3 and source reconciliation: pinned physical sc4 ownership, fsync acknowledgement, unknown-version refusal, generic-save preservation and committed-prefix corruption refusal remain mandatory. [[c1]]
- s1 analyzeBundles[0]: CLI run/resume and process receipt boundaries remain independent from tool permissions, workflow approval and daemon state; no untrusted model/browser ownership. [[c1]]
- Approved HLD recovery revision6 evolves sc2/sc3/sc4/sc5 intentionally. Normal v1 request/answer semantics and all completed predecessor safeguards remain compatibility invariants; no old qualification is claimed for new code. [[c2]]
- Recovery controls cannot refund execution occupancy or create native dispatch authority. Current queue capacity6, scoped PID/start/exit proof and independent tool/workflow approval remain mandatory even during explicit recovery. [[c1]]

## 8. Test strategy

**Test framework:** `Use existing node:test and node:assert/strict suites found by test.locate, existing injected SqliteDatabase backed by node:sqlite for real files, production adapters/session-output and owned child-process helpers, and S002/S003 real Chrome nonce-shell fixtures. Run via the canonical coordinator in docs/testing.md on Node22.22.1+ within22; no raw emitting build or test runner. Keep all native LLM/provider probes sequential. Tests requiring unavailable providers/platform proofs are explicitly blocked, not silently skipped/pass; final enablement requires actual retained evidence. Extend the frozen-source S003 owned qualification approach with a new S004 driver for affected predecessors and exact named-case completeness, using new S004 evidence destinations so historical qualifications remain intact. Existing S001-S003 source manifests remain historical; record intentional approved shared-contract deltas in S004 rather than modifying old evidence or weakening old gates. Native providers run sequentially; multiple owned fake children/SQLite handles may exercise concurrency without parallel LLM calls.`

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
  - Subjects: `Claude Codex and Vibe native Q&A outcomes resume the exact originating session`, `explicit Q&A retry skip restart and request cancellation preserve immutable decisions`
  - Fixtures: `New proposed vscode-plugin/src/chat/__tests__/qa-session-native.test.ts with explicit native opt-in and owned child/profile/output roots. Record binary path/digest/version/argv capabilities, nativeSessionId, origin/continuation turn/cursor, normalized request/outcome hashes and positive process exit; never answer bodies/auth material.`, `Run Claude, Codex and Vibe serially through actual CLI adapters/OAuth: request fixed benign mixed question group, Submit/Reject/Cancel, follow-up correction, origin binding, second group, real reload output observation and actual benign tool-permission denial independent from Q&A. Assert provider transcript/result receives one exact canonical outcome before queued message markers.`, `Qualify CLI parser item-final/cumulative/UTF8/checkpoint behavior and replayUnsafe using native outputs; prove missing transport support is disabled with explicit diagnostic. No globally registered MCP changes, native-tool privilege additions or direct REST.`, `Pause/terminate only owned fixture processes to verify pre-spawn safe retry proof and post-spawn uncertain delivery fence; never kill another user's session. Actual external prompt acceptance is at-most-one automatic dispatch, not exactly-once. Missing provider/auth/quota/native launch access blocks release and requires input, not a weaker test.`, `For each installed/qualified Claude/Codex/Vibe binary, run sequential explicit retry/skip/restart/request-cancel recovery cases and at least one actual owned stop/disconnect/reattach scenario. Verify exact origin or explicitly restarted native binding, immutable decision and queued order. Capture evidence of external ambiguity honestly; no exactly-once claim. Fixture-only or missing native/auth capability cannot count as release qualification.`
- **smoke** — Bind full end-to-end release proof to approved designs and exact frozen source inputs.
  - Subjects: `S004 full affected qualification preserves S001 S002 S003 contracts and reference budgets`
  - Fixtures: `Canonical backend/native/workspace build; extension host/webview typechecks/bundle; browser import/CSP boundaries; every required/affected S001/S002/S003 fixture plus new schema/queue/setup/outbox/session-lock/process/extension wiring/native probes. Only previously disclosed chat-panel fixture may use force-exit; new fixtures close naturally.`, `Reference32questions/32options/256KiB components and100historic groups, >=100trusted edits/40tabs: p95 input<=100ms/tab<=150ms/durable ack<=500ms; real disk/SQLite/provider scheduling separated. Persist raw samples, exact head bytes, machine/runtime/CLI versions, all source/log hashes and canonical gate results.`, `Freeze before/after manifest, approvals/upstream content hashes, generated companions, literal named-case completeness, reached crash boundary accounting and all child/group cleanup. No source drift/skips/missing cases or installed-VSCodeGUI/physical-power-loss claim. Authoring capability enabled last, only for the qualified binary/version and protected generation.`, `S004 qualification additionally binds approved HLD revision6 and current rebased LLD, new ER/sequence/recovery UX companions, recovery action/attempt and transfer fault accounting, all affected attachment/queue/setup/retention/extension wiring suites. Intentional foundation source changes must be named and semantically requalified; retain prior1055-case qualification unchanged as historical evidence.`
- **contract** — Prove the revised HLD recovery state machine and closed protocol, with normal v1 behavior preserved.
  - Subjects: `explicit Q&A retry skip restart and request cancellation preserve immutable decisions`, `Q&A v2 migration and generic saves preserve recovery audit and strict v1 compatibility`
  - Fixtures: `Extend src/shared/__tests__/chat-qa-state.test.ts and protocol/state fixtures with normal transition table versus dedicated recovery commits, unchanged terminal request/response/hash/resolution bytes and one canonical event per recoveryId. Retry creates new attempt, skip is not completed, restart has an explicit new binding, cancel applies only before terminal.`, `Forged proof/auth IDs, different identity/resolution/attempt, old generation/view, conflicting reused recoveryId, numeric revision exhaustion, unknown fields/getters, oversized32KiB control/status metadata, IDs at Unicode limits and exact original256KiB payloads. Client action cannot carry ownership/proof or grant approvals.`, `Strict v1 state retains original behavior and rejects v2-only skipped/events; v2 decode requires reader2 and validates event/record/attempt correlation. Simulated reader1 refuses/preserves v2. Memory/durable normal and recovery command sequences match normalized semantics.`
- **integration** — Prove process/control/receipt and cross-store recovery with real native filesystem/SQLite boundaries.
  - Subjects: `Q&A recovery ownership coalesces retries without releasing live execution`, `recovery head queue and transfer crashes reconcile without duplicate execution`, `recovery chat transfer preserves order messages and attachment custody exactly once`, `Q&A v2 migration and generic saves preserve recovery audit and strict v1 compatibility`
  - Fixtures: `New proposed vscode-plugin/src/chat/__tests__/qa-session-recovery-actions.test.ts and qa-session-transfer.test.ts plus current native helpers; real createQaFileBinding, session routing, session queue factory/worker and independent SQLite connections. No generic get/save substitution.`, `Cross-window conflict and duplicate recoveryId; delayed real mutation/Stop beyond both retry clocks; control owner death, live prior child and dead prior owner; verified Stop failure/EPERM/reused PID; old callbacks after a new attempt/request. Assert exact process launch counts, retained occupancy, current gate and immutable terminal, not merely number of function calls.`, `SIGKILL/fault every reached boundary: v1->v2 publication; authorization/queue reservation; canonical event+attempt/skipped commit; acknowledgement; old/new process receipt; gate cleanup; fresh destination head; each copied attachment; final queue transfer transaction; view switch. Cold independent readers reconcile old/new complete revision and actual operation, never assume no-child from no receipt.`, `Transfer selected queued never-started rows only; concurrently claimed/changed rows refuse atomically. Source/destination attachment path/byte/digest validation, symlink escape refusal, copy/fsync failure, queue commit uncertainty and retry/reload produce same destination and no duplicate messages. Delete/evict source AFTER completed transfer and verify destination attachments still open; staged pins prevent sweep/removeSession races before commit.`, `Generic metadata/replay/save/retention after recovery cannot regress current attempt, erase events or revive pending. Keep S003 committed-prefix damaged/orphan/torn-tail tests. New writer/reader migration preserves unrelated head/rows bytes and older unknown roots.`
- **integration** — Verify complete recovery UX through existing real browser/host/queue path.
  - Subjects: `every Q&A failure exposes accessible recovery without disabling the composer`, `explicit Q&A retry skip restart and request cancellation preserve immutable decisions`
  - Fixtures: `Extend disk/queue-backed Chrome shell fixtures and normal host lifecycle: every detector/error state must yield a bounded explanatory message and at least one working appropriate status/Stop/retry/skip/restart/cancel/new-chat/copy/export action. Assert composer usable, queued messages and local drafts retained, not just that a button exists.`, `Keyboard/pointer focus, tooltips/accessible names, monochrome theme icons in light/dark/high contrast. Answer readonly latch remains; distinct recovery controls continue working on resolved records. Reload/status restores in-progress recovery without another prompt. Retry uncertainty confirmation explains duplicate effects; Stop never resends; skipped is never Delivered.`, `Safe separate-chat recovery when old process/owner is unknown: no new work in the old native session, existing capacity preserved, selected message/attachment transfer exact and unselected/new source messages unchanged. A storage/provider failure still offers data-preserving recovery instead of raw-file editing or permanent blocked UI.`, `Independent tool permission/workflow approvals remain untouched by every recovery control and forged action. A new recovery/request generation defeats stale action/status/clear messages.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Q&A gates preserve same-session FIFO and existing cross-session capacity`, `native producer proof installs pending Q&A without an eligibility gap`, `Q&A restore and delivery status preserve native widget targets and independent approvals`, `every Q&A failure exposes accessible recovery without disabling the composer`, `Q&A recovery ownership coalesces retries without releasing live execution` |
| `ac2` | `Submit Reject and Cancel deliver immutable outcomes before queued messages`, `Q&A continuation claims are unique epoch-fenced and immune to ordinary message actions`, `Claude Codex and Vibe native Q&A outcomes resume the exact originating session`, `explicit Q&A retry skip restart and request cancellation preserve immutable decisions`, `recovery chat transfer preserves order messages and attachment custody exactly once` |
| `ac3` | `head queue and process crashes never lose outcomes or blindly replay prompts`, `protected Q&A schema cutover fences real v3 connections and unverified old processes`, `Q&A restore and delivery status preserve native widget targets and independent approvals`, `explicit Q&A retry skip restart and request cancellation preserve immutable decisions`, `recovery head queue and transfer crashes reconcile without duplicate execution`, `Q&A v2 migration and generic saves preserve recovery audit and strict v1 compatibility`, `every Q&A failure exposes accessible recovery without disabling the composer` |
| `ac4` | `Claude Codex and Vibe native Q&A outcomes resume the exact originating session`, `Q&A restore and delivery status preserve native widget targets and independent approvals`, `S004 full affected qualification preserves S001 S002 S003 contracts and reference budgets`, `explicit Q&A retry skip restart and request cancellation preserve immutable decisions`, `every Q&A failure exposes accessible recovery without disabling the composer` |

## 9. Migration

**State before:** s1 analyzer/source evidence and completed-story impact: S001 request/schema/state transport, S002 widgets and S003 v1 durable storage/restoration are qualified historical baselines. Current production queue is schema3/session-leases/capacity6 and production Q&A authoring is still disabled. Shared recovery, v2 storage and targeted controls are now specified by approved HLD revision6 but are not implemented. Prior S004 LLD's permanent-block option is superseded by the recorded user decision and approved HLD.

**State after:** Protected schema4 queue and version-aware sc4 integration deliver normal Q&A outcomes before same-session ordinary messages, with canonical version2 recovery audit, current attempt/control proof and explicit skipped disposition. Status/Stop/retry/skip/restart/cancel/new-chat/transfer preserve decisions, local text and queued work; no failure is a permanent product dead-end. Normal v1 semantics stay supported by strict legacy decoding, old writers refuse v2, actual native delivery/recovery is qualified before enabling host authoring.

**Zero downtime:** no — **Data rewrite:** yes

**Steps**

1. Rebase S004 LLD on approved recovery HLD revision6 and obtain its own human approval before PLAN/build. Record intended sc2/sc3/sc4/sc5 implementation deltas under S004; completed predecessor records remain historical and are not reopened to claim new behavior. — ↩ rollbackable _(needs: `Approved recovery HLD; no unresolved product question.`)_
2. Implement approved pure/durable recovery parity and strict v1/v2 decode with default legacy behavior retained where explicitly selected. Add private queue/control/attempt/transfer primitives and host/UI integration behind authoring-disabled capability. Preserve prior source/evidence manifests; qualify changed consumers in a new S004 record. — ↩ rollbackable _(needs: `Approved S004 LLD/PLAN; current clean-source analysis; no production Q&A enablement.`)_
3. Qualify complete action/state/error/ownership/crash/migration/attachment-transfer/browser and affected predecessor suites on owned fixtures, plus sequential actual CLI outcome/recovery round trips. Verify generated UX/ER/sequence source/rendering and type/bundle/CSP boundaries. A skipped/unavailable required native capability blocks release with a precise actionable explanation, not a fabricated pass. — ↩ rollbackable _(needs: `Frozen S004 candidate; native runtime/provider access; old qualifications retained unchanged.`)_
4. Controlled repo cutover from actual schema3 to4: stop new unsafe admission, inventory all supported old hosts/session leases/native processes/head writers, positively prove quiescence, preserve/synchronize verified backup and atomically install schema4 metadata/tables/lease discriminants/writer triggers. Refuse unknown proof; do not kill unrelated work. Before first cutover, unaffected ordinary schema3 chat may remain available when no Q&A data exists. — ✕ non-rollbackable _(needs: `Exclusive cutover owner; complete current process/compatibility evidence; no unknown old native work.`)_
5. For new eligible Q&A admissions create canonical v2 state. Existing strict supported v1 Q&A migrates under the same physical lock before v2 recovery/writes: preserve every request/draft/terminal hash and row plus unrelated metadata, initialize recoveryEvents empty and synchronize publication. Unknown/future/damaged roots remain preserved with recovery/copy/fresh-session UX; never normalize them or promote an unsafe physical owner. — ✕ non-rollbackable _(needs: `Schema4 proof capability; writerVersion2; actual native sync/locks/root guard; record/source CAS current.`)_
6. Enable host-supplied authoring only after all normal/recovery release checks and human S004 BUILD approval. Per launch reserve producer gate; per explicit recovery authorize a scoped current operation. Capability loss pauses only unsafe work while composer/status/recovery alternatives remain accessible; no bypass of physical execution proof/capacity/tool approval. — ✕ non-rollbackable _(needs: `Qualified installed provider version/binary, schema4 generation and sc4v2 capability current; end-to-end proofs complete.`)_
7. Disablement stops new authoring while supported recovery/readers remain available. Do not downgrade schema4, restore old snapshots over live receipts, strip v2 audit, mark skipped as completed or delete a live process/gate. Recovery transfer creates verified independent storage/session and copies attachments before atomically moving selected never-started rows; staged pins and exact receipt reconciliation retain all source evidence. — ✕ non-rollbackable _(needs: `No data loss/blind replay; supported recovery and retention proofs.`)_

**Backward compat:** Ordinary user message shape, queue FIFO/capacity6, request/answer semantics, existing drafts/tabs/focus, immutable terminal decisions, tool permissions and workflow approvals remain compatibility requirements. Recovery is an approved intentional shared-contract evolution, not byte-identical new source under old qualification. Legacy v1 decode/default bindings preserve their existing normal behavior and reject all v2-only data; new recovery writes require v2/minReader2. Older binaries cannot write new canonical state or protected schema4. No automatic downgrade or generic-save loss of audit; fresh-chat escape is an explicit separate session and moves only never-started selected work. No zero-downtime claim for unproven old writer quiescence.

## 10. Alternatives considered

### 10.1 a1: Private queue metadata with canonical recovery audit — **CHOSEN**

Keep ordinary messages unchanged; add private session gates, delivery attempts, recovery controls and transfer receipts beside them.

Smallest complete shape: consume approved sc1-sc5, retain canonical version2 head plus recovery events and existing ordinary message schema. In the same protected schema4 queue database, keep private producer/gates, unique logical outcome and per-attempt receipts, scoped recovery-control work and idempotent transfers. One transactional eligibility/claim path prevents ordinary dispatch overtaking a pending decision, uncertain process or unsettled recovery. UI controls use approved targeted commands; only host-acquired proof authorizes canonical delivery-changing recovery.

### 10.2 a2: Tagged work in the existing message table

Migrate every queued row into a user/outcome/recovery tagged union, with the same canonical v2 audit and scoped ownership.

Consume the same approved recovery state machine and versioned storage, but expand the existing messages table/API to represent ordinary messages, internal outcome attempts and recovery work. Keep gates/claims and transfers transactional. Every queue worker/outbox/filter/retry/cancel/dismiss/retention caller must discriminate all kinds without exposing internal actions as ordinary messages.

**Rejected because:** Broader ordinary-message/API migration adds internal-action replay/dismiss risk without removing any recovery/durability obligation.

## 11. UX

- [UX mock](./ux-mock.html)

## 12. References

- **[[c1]]** `analyze-bundle` `s1.analyzeBundles[0]` — "Analyzer symbol/data-model/usage/text/test/file profiles located shared QaHostStore/QaProducerProof/QaContinuationItem, createChatPanelHost, createSessionQueueWorker and sessionQueueWait. Graph caller"
- **[[c2]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/HLD.md`
- **[[c3]]** `analyze-bundle` `S004 recovery transfer/process analysis` — "Multi-turn analysis located AttachmentStore/createAttachmentStore, seven inferred callers including extension/tests, observeProcess/processDeparted and createQaFileBinding. Graph coverage incomplete; "
- **[[c4]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S001/BUILD.md`
- **[[c5]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S002/BUILD.md`
- **[[c6]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/BUILD.md`
- **[[c7]]** `stakeholder` `User recovery decision, 2026-12-11` — "chat shouldn't get blocked for any reason, there has to be a proper recovery"
- **[[c8]]** `step-output` `s4`
- **[[c9]]** `step-output` `s5`
- **[[c10]]** `step-output` `s6`
- **[[c11]]** `step-output` `s7`

## Citations

- **[[c1]]** `analyze-bundle` `s1.analyzeBundles[0]` — "Analyzer symbol/data-model/usage/text/test/file profiles located shared QaHostStore/QaProducerProof/QaContinuationItem, createChatPanelHost, createSessionQueueWorker and sessionQueueWait. Graph caller"
- **[[c2]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/HLD.md`
- **[[c3]]** `analyze-bundle` `S004 recovery transfer/process analysis` — "Multi-turn analysis located AttachmentStore/createAttachmentStore, seven inferred callers including extension/tests, observeProcess/processDeparted and createQaFileBinding. Graph coverage incomplete; "
- **[[c4]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S001/BUILD.md`
- **[[c5]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S002/BUILD.md`
- **[[c6]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/BUILD.md`
- **[[c7]]** `stakeholder` `User recovery decision, 2026-12-11` — "chat shouldn't get blocked for any reason, there has to be a proper recovery"
- **[[c8]]** `step-output` `s4`
- **[[c9]]** `step-output` `s5`
- **[[c10]]** `step-output` `s6`
- **[[c11]]** `step-output` `s7`
