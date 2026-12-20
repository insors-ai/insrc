<!-- insrc:artifact PLAN-dd79c32976299859-s4 -->

# Plan: STORY-dd79c32976299859-s4

## Summary

**Epic:** `present-structured-q-chat`
**LLD run:** `wf-1796968595792-paomtn`
**LLD effective hash:** `09e21895a216...`

Build S004 in dependency order from approved recovery contracts and versioned storage through protected queue ownership, native outcome delivery, explicit recovery and safe message/attachment transfer. Separate host control and browser UX work, then prove compatibility, real crashes, browser behavior, all three actual providers and reference latency. Production authoring remains disabled until final qualification and human BUILD approval; failed interactions always retain supported recovery and user data. For this S004 handoff only, T26 records the user's2026-12-20 acceptance of the exact503.7626953125ms full-host-to-ack result in run4442999a-d40d-4257-be56-f27b42696e2b on unchanged implementation/test bytes; retain1490/1491 raw passes and the failed original500ms assertion without substituting a new measurement.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`, `s3`

s1: consume sc1/sc2/sc5 unchanged: closed schemas, independent256KiB bounds, logical identity+hash, one unresolved, terminal immutability, resolution uniqueness, host-only admit/activate/delivery, bounded opt-in assistant transport and checkpoints. Qualified779/20 files; actual native CLI delivery explicitly deferred. s2: consume targeted sc3 and native widget/controller: group Submit/Reject/Cancel, owned read-only latch, one actual mutation tail through retry deadlines, immutable terminal and draft overlays/focus. Qualified967/29 files; no provider/storage production authoring. s3: consume sc4 file-capability, physical routing/retention, real fsync publication, immutable anchors and normal async restore; no get/save emulation or timestamp reconciliation. Final correction validates physical committed NDJSON prefix before read/save/mutate/repair, including orphan/torn-tail evidence preservation. Completed approved-with-override;1055/45-file qualification adc04f0a-eac1-41b4-aa57-bc470c89f5e0 on67a3590ae,88 frozen sources,17SIGKILL+15exception cases, p95 input29.6/tab35/hostack181.95ms. S004 must preserve all affected tests, committed-prefix fix, phase semantics, unknown-version refusal and full-session resolution uniqueness. All predecessors intentionally withhold production authoring and native dispatch; S004 adds operational integration, not alternative answer/UI/storage authority. Existing per-session queuev3 concurrency6 and independent tool permissions/workflow approvals remain authoritative. Compatibility marker alone is insufficient to fence pre-feature writers; native provider delivery, final cutover and old-writer quiescence are S004 obligations. No installed VSCodeGUI/physical-power-loss/exactly-once external execution claim is inherited. Approved HLD recovery revision6 is now the authority for S004: preserve v1 behavior as a compatibility lane, add closed v2 recovery semantics and explicit minimum-reader fencing, update the pure reference and physical validator consistently, extend targeted controls and requalify all touched consumers. These deliberate shared-contract implementation/migration deltas are now specified by the HLD, not invented inside S004. Existing S001-S003 approval/test evidence covers original frozen versions only; new qualification must prove the evolved code and retain historical evidence. No retroactive passing claim. The user's permanent-block option is rejected; every failed/uncertain/pending recovery state has supported status/stop/retry/skip/restart/cancel/fresh-chat routes. Plan sizing separates actual existing contracts from proposed integration. Keep7/9/12 completed predecessor task records and779/967/1055 historical tests intact. Every changed shared type/validator/storage/protocol consumer must be requalified in S004; v1 normal behavior and S003 orphan/damaged-prefix regression remain explicit cases. The plan must not combine independent native-provider acceptance with mocked or skipped evidence, conflate control ownership with process occupancy, or let final authoring enable before all recovery/compatibility/latency proofs. No retrospective approval or legacy review endpoint is used.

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

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Implement approved recovery contracts and pure reference semantics | M | approved r1 | — | unit: normal Q&A transitions preserve v1 semantics alongside authorized recovery; unit: recovery reference transitions preserve immutable decisions and idempotent recovery identities | [[c4]] [[c6]] |
| 2 | **`t2`** Add strict v1/v2 readers and recovery control validation | M | approved r1 | `t1` | unit: Q&A readers strictly separate v1 v2 and future recovery state; unit: targeted recovery controls reject forged oversized and stale metadata | [[c4]] [[c5]] [[c6]] |
| 3 | **`t3`** Implement atomic v2 migration and durable recovery publication | M | approved r1 | `t1`, `t2` | integration: native v2 recovery publication and v1 migration are atomic and lossless; integration: recovery publication uncertainty retains actual work and identical retry semantics | [[c4]] [[c5]] [[c6]] [[c8]] |
| 4 | **`t4`** Preserve v2 audit through generic stores wrappers and retention | M | approved r1 | `t3` | integration: generic session writes preserve canonical v2 recovery audit; integration: v2 capability routing and retention preserve physical ownership and staging pins | [[c5]] [[c6]] |
| 5 | **`t5`** Add protected schema4 queue cutover | M | approved r1 | — | integration: protected Q&A schema4 migration preserves ordinary rows and fences open v3 writers; integration: Q&A cutover refuses unproven old hosts and native processes | [[c5]] [[c6]] [[c8]] |
| 6 | **`t6`** Implement transactional session gates and ordinary eligibility | M | approved r1 | `t5` | integration: transactional Q&A gates preserve same-session FIFO and cross-session capacity; unit: stale eligibility snapshots cannot bypass a new Q&A gate | [[c5]] [[c6]] |
| 7 | **`t7`** Implement unique outcome attempts and head queue reconciliation | M | approved r1 | `t3`, `t4`, `t6` | integration: one logical Q&A outcome reconciles unique current attempts without ordinary message replay; integration: completed skipped and uncertain heads reconcile queue receipts conservatively | [[c5]] [[c6]] |
| 8 | **`t8`** Implement recovery control ownership and scoped process proof | M | approved r1 | `t5`, `t6`, `t7` | integration: recovery control retries retain actual execution occupancy and current ownership; integration: scoped status and Stop cannot grant resend or target an unrelated process | [[c4]] [[c5]] [[c6]] |
| 9 | **`t9`** Coordinate explicit retry skip restart and cancellation | M | approved r1 | `t3`, `t7`, `t8` | integration: explicit retry skip restart and cancellation preserve immutable Q&A outcomes; integration: conflicting recovery commands and stale generations cannot create a second attempt | [[c4]] [[c5]] [[c6]] |
| 10 | **`t10`** Integrate producer staging admission and activation | M | approved r1 | `t3`, `t4`, `t6`, `t7` | integration: producer proof installs pending Q&A without an eligibility gap; integration: invalid stalled and replayed candidates retain supported cancellation and recovery | [[c4]] [[c5]] [[c6]] |
| 11 | **`t11`** Integrate serialized native outcome dispatch and completion | M | approved r1 | `t7`, `t8`, `t9`, `t10` | integration: serialized Q&A dispatch preserves origin binding and verified process completion; integration: uncertain native dispatch and new question handoff never release or bypass the current gate | [[c4]] [[c5]] [[c6]] |
| 12 | **`t12`** Implement atomic recovery transfer transactions | M | approved r1 | `t5`, `t6`, `t8` | integration: recovery transfer transactions move selected unstarted rows once in original order; integration: concurrent source claims and changed selections refuse recovery transfer atomically | [[c5]] [[c6]] |
| 13 | **`t13`** Prepare recovery chats and destination attachment custody | M | approved r1 | `t4`, `t12` | integration: recovery destination owns durable attachment copies after source deletion; integration: failed recovery preparation retains source data and staging custody | [[c5]] [[c6]] [[c9]] |
| 14 | **`t14`** Integrate host recovery commands and targeted status | M | approved r1 | `t2`, `t9`, `t10`, `t11`, `t13` | integration: host recovery controls and statuses are scoped to current view record and operation; integration: observational recovery and forged actions cannot mutate delivery or grant approvals | [[c4]] [[c5]] [[c6]] [[c9]] |
| 15 | **`t15`** Implement accessible recovery controls and queue transfer selection | M | approved r1 | `t14` | unit: recovery controls preserve readonly answers composer drafts and actionable errors; integration: recovery icons confirmation and transfer selection preserve accessibility and explicit intent | [[c4]] [[c5]] [[c6]] [[c9]] |
| 16 | **`t16`** Verify cross-story compatibility and independent authority | M | approved r1 | `t4`, `t6`, `t11`, `t14`, `t15` | integration: S004 integration preserves legacy chat queue selection permission and artifact authority; integration: S004 compatibility retains original durable prefix protection and separate corrections | [[c6]] [[c7]] [[c10]] |
| 17 | **`t17`** Qualify native recovery execution crashes and owner races | M | approved r1 | `t9`, `t11`, `t15` | integration: native recovery execution crash boundaries preserve decisions without duplicate dispatch; integration: independent recovery owner races retain occupancy and reject late callbacks | [[c6]] [[c7]] |
| 18 | **`t18`** Qualify transfer and attachment publication crash recovery | M | approved r1 | `t12`, `t13`, `t15`, `t17` | integration: native recovery transfer crashes preserve messages and destination attachment custody; integration: transfer staging pins and cleanup survive source retention races | [[c6]] [[c7]] |
| 19 | **`t19`** Qualify real browser recovery and restoration | M | approved r1 | `t14`, `t15`, `t16`, `t17`, `t18` | integration: real disk and queue browser recovery restores every actionable failure state; integration: native browser recovery delays retain focus drafts exact counts and current generations | [[c7]] [[c9]] |
| 20 | **`t20`** Build owned native provider qualification harness | M | approved r1 | `t11`, `t14`, `t15`, `t17`, `t18` | smoke: native provider qualification harness enforces serial owned runs and complete evidence; integration: native qualification timeouts retain actual process ownership until verified closure | [[c7]] [[c8]] |
| 21 | **`t21`** Qualify actual Claude delivery and recovery | M | approved r1 | `t20` | live: Claude native Q&A outcomes and recovery resume the exact originating session; live: Claude native interrupted recovery preserves ordering process proof and independent permissions | [[c7]] |
| 22 | **`t22`** Qualify actual Codex delivery and recovery | M | approved r1 | `t20` | live: Codex native Q&A outcomes and recovery resume the exact originating session; live: Codex native interrupted recovery preserves ordering process proof and independent permissions | [[c7]] |
| 23 | **`t23`** Qualify actual Vibe delivery and recovery | M | approved r1 | `t20` | live: Vibe native Q&A outcomes and recovery resume the exact originating session; live: Vibe native interrupted recovery preserves ordering process proof and independent permissions | [[c7]] |
| 24 | **`t24`** Qualify reference UI and durable acknowledgement latency | M | approved r1 | `t17`, `t18`, `t19` | integration: native v2 Q&A input tabs and durable acknowledgement meet reference budgets; integration: recovery activity preserves immediate typing with retained raw latency evidence | [[c7]] |
| 25 | **`t25`** Prepare final authoring readiness and operational recovery guide | M | approved r1 | `t16`, `t19`, `t21`, `t22`, `t23`, `t24` | unit: production Q&A authoring requires explicit flag and current qualified capabilities; integration: disabled or lost authoring capability preserves supported restoration and recovery | [[c4]] [[c6]] [[c7]] [[c8]] |
| 26 | **`t26`** Run final frozen-source qualification critical review and handoff | M | approved r1 | `t25` | smoke: S004 canonical builds browser boundaries and approved companion sources pass; smoke: S004 full frozen-source affected and native qualification has no missing or skipped cases; smoke: S004 critical review and BUILD handoff bind recovery proofs sources approvals and cleanup | [[c7]] [[c8]] [[c9]] [[c10]] [[c11]] |

### 2.1 TASK-dd79c32976299859-s4-t1 — Implement approved recovery contracts and pure reference semantics

Implement the revised sc2/sc3/sc4/sc5 type vocabulary and deterministic memory recovery behavior; retain sc1 answer semantics and normal v1 behavior.

**Acceptance checks:**
- Normal draft/resolve/delivery commands retain existing semantics; only host-authorized recover can leave needs-attention and create a new attempt or skipped disposition.
- RecoveryId idempotence, identity/revision/attempt/proof checks and immutable terminal/hash/resolution hold for every action; status/Stop are not resend authority.
- Keep compilation-safe existing consumers behind disabled production authoring and name intentional shared-source deltas. Only minimal exhaustiveness guards may keep existing consumers compiling; no partial production recovery is enabled.

### 2.2 TASK-dd79c32976299859-s4-t2 — Add strict v1/v2 readers and recovery control validation

Implement version-aware canonical/event and targeted control/status parsing, with closed metadata limits and no implicit state normalization.

**Acceptance checks:**
- Strict v1 rejects v2-only skipped/recovery fields; reader1 refuses/preserves v2 and reader2 validates canonical event/record correlation.
- Recovery controls/status have exact targets, bounded ids/32KiB payloads, no getters/unknown fields and no client-supplied proof.
- Request/response/draft limits and independent schema/type parity remain unchanged.
- Browser projections contain the current record/control state only, not the whole historical recovery ledger; malformed v2-under-v1 data is refused.

### 2.3 TASK-dd79c32976299859-s4-t3 — Implement atomic v2 migration and durable recovery publication

Extend the physical binding with proof-verified recovery and lossless locked v1 migration using the existing fsync/uncertainty contract.

**Acceptance checks:**
- Preserve request/draft/terminal hashes, revisions, transcript rows and unrelated fields on migration; unknown/damaged/ambiguous heads remain untouched.
- Recovery event and resulting attempt/skipped state publish in one canonical revision; duplicate recovery retries do not write another event/attempt.
- Actual-work tails, current ownership/CAS and prepublication versus ambiguous publication semantics remain correct at every boundary.

### 2.4 TASK-dd79c32976299859-s4-t4 — Preserve v2 audit through generic stores wrappers and retention

Forward version/proof capabilities and protect recovery audit/current state across ordinary save/replay/root routing and eviction.

**Acceptance checks:**
- Stale generic snapshots cannot remove/regress v2 events/current attempt or revive an answer; forged higher/equal-conflicting state refuses.
- Pinned physical roots, duplicate-owner ambiguity, reader refusal and committed-prefix/orphan/torn-tail preservation remain intact.
- Retention protects live execution/control/transfer staging; skipped cleanup is explicit and does not erase unresolved evidence.

### 2.5 TASK-dd79c32976299859-s4-t5 — Add protected schema4 queue cutover

Evolve actual schema3 with private gate/attempt/control/transfer tables, lease work discrimination and connection-local writer fences.

**Acceptance checks:**
- Backup and preserve ordinary rows/order/retries; already-open v3 connections fail protected DML after cutover.
- Require positive old-host/session-lease/CLI/head-writer quiescence and complete proof coverage; no heartbeat-based assumption, unrelated kill or silent downgrade.
- WAL/FULL durability, unsupported runtime/newer schema/migration interruption and pre-cutover ordinary-chat availability follow the LLD.

### 2.6 TASK-dd79c32976299859-s4-t6 — Implement transactional session gates and ordinary eligibility

Reserve producer gates and enforce pending/delivery/recovery waits in the actual queue head/ack transaction and outbox explanation.

**Acceptance checks:**
- Every ordinary dispatch path rechecks gate/current lease/FIFO/capacity in one transaction, including retries/review-pane messages.
- One pending chat does not globally block others; capacity6 and one execution per session remain unchanged.
- Producer reservation exists before authoring/spawn and only current matching no-request/pending transfer can clear it; snapshot waits are explanatory only.

### 2.7 TASK-dd79c32976299859-s4-t7 — Implement unique outcome attempts and head queue reconciliation

Materialize canonical terminal+ready into one logical outcome with distinct attempt/process/completion metadata.

**Acceptance checks:**
- Full identity/hash/resolution key is stable; upsert and current-attempt CAS are idempotent across independent connections.
- Ready/completed/skipped/missing/unknown/conflicting head observations reconcile conservatively; no transcript-derived authority or fabricated absence.
- Internal work is not addressable by ordinary cancel/resend/dismiss/retry actions and is not dropped because the user outbox is full.

### 2.8 TASK-dd79c32976299859-s4-t8 — Implement recovery control ownership and scoped process proof

Add separately owned recovery controls, current-generation fences and verified status/Stop routing without refunding execution occupancy.

**Acceptance checks:**
- Duplicate recoveryId shares actual work through deadlines; conflicting/stale owners/views/actions refresh current state without another external action.
- Control handoff/reclaim/restore preserves actual old process receipt and occupancy until positive exit/no-child proof; EPERM/unknown/reused PID is safe.
- Stop targets only the owned scope and does not authorize resend; unrecoverable observation exposes explicit independent-chat escape and preserves composer text.

### 2.9 TASK-dd79c32976299859-s4-t9 — Coordinate explicit retry skip restart and cancellation

Bind the approved delivery-changing recovery actions to canonical proof/CAS and current queue attempts.

**Acceptance checks:**
- Retry uses the identical accepted response in a distinct explicit attempt; skip commits non-delivery without claiming success or a provider call.
- Restart uses a user-authorized fresh native binding after verified old exit, preserving history and approval ceiling; no silent provider retarget/grant.
- Cancel applies only before terminal; valid pending/stalled requests and invalid staging have correct separate outcomes/discard. Partial/uncertain recovery remains actionable and idempotent.

### 2.10 TASK-dd79c32976299859-s4-t10 — Integrate producer staging admission and activation

Wire bounded candidate source proof into the host and durable gate transition while keeping production authoring disabled.

**Acceptance checks:**
- Candidates are private/nonactionable; canonical admit/activate follows trusted native terminal and actual process exit.
- Origin identity/hash/cursor/native-session checks and one unresolved record prevent replay/conflicting replacement.
- No eligibility gap when original work finishes; malformed/stalled candidates have supported cancellation/discard/Stop/recovery paths.

### 2.11 TASK-dd79c32976299859-s4-t11 — Integrate serialized native outcome dispatch and completion

Use existing adapters/session locks/shouldSpawn/process receipts to deliver current outcome attempts and recover observers safely.

**Acceptance checks:**
- Durable launch intent and reservation precede spawn; record receipt/running and require correlated success plus real exit before completed.
- No missing receipt/EOF/timeout implies no-child or success; post-spawn uncertainty never automatically resends or frees the session.
- Original native binding, permission follow-up chains and new-Q&A gate transfer are correct; late old completion cannot clear newer work.

### 2.12 TASK-dd79c32976299859-s4-t12 — Implement atomic recovery transfer transactions

Add source-scoped recovery/destination reservation and idempotent selection/queue move receipts.

**Acceptance checks:**
- Only explicit unchanged never-started queued rows move; a concurrent claim/change refuses atomically and running/unknown work never transfers.
- One recoveryId yields one destination and exact sorted message inserts/source removal transaction; source ordinary actions cannot create duplicates.
- Transaction requires verified destination preparation receipts; staged pins and crash reconciliation preserve source data and unselected/newly typed messages.

### 2.13 TASK-dd79c32976299859-s4-t13 — Prepare recovery chats and destination attachment custody

Wire destination head creation, safe bounded attachment copies/synchronization and retention pins before queue transfer publication.

**Acceptance checks:**
- Destination chat/native identity is independent; never resumes uncertain old native handle or fabricates canonical decisions from corrupt source snapshots.
- Validate owned source references/path/symlink/actual bytes; destination owns synchronized copies and remains valid after source removal/eviction.
- Failed copy/fsync/commit leaves source intact and staged owned cleanup/pins correct; view switches only after confirmed exact transfer receipt.

### 2.14 TASK-dd79c32976299859-s4-t14 — Integrate host recovery commands and targeted status

Wire the host/worker protocol bridge, command authorization and current-view/operation status without implementing the browser control row yet.

**Acceptance checks:**
- Current targeted recovery controls dispatch only to their scoped host/control owner; observational status/Stop do not become delivery-changing commits.
- Record/recovery generation and current view/revision checks reject stale or forged actions/status without granting tool/workflow approval.
- Expose accurate progress/available actions for every failure and preserve the normal pending/terminal projection and actual-work semantics.

### 2.15 TASK-dd79c32976299859-s4-t15 — Implement accessible recovery controls and queue transfer selection

Render the separate icon-only recovery UI and explicit transfer selection using the completed host bridge; retain existing answer/composer behavior.

**Acceptance checks:**
- Every failure exposes a working appropriate recovery/status/Stop/retry/skip/restart/cancel/new-chat/copy/export route with retained composer/outbox/local text.
- Readonly accepted answers stay immutable while separate recovery controls work; stale targets/statuses cannot suppress current actions or reopen editing.
- Icon-only monochrome theme controls, accessible names/tooltips/focus, uncertainty confirmation, skipped-versus-delivered labels and reload progress match saved mocks.

### 2.16 TASK-dd79c32976299859-s4-t16 — Verify cross-story compatibility and independent authority

Qualify end-to-end queue/host/store integration against legacy selection, permissions, workflow approval and existing rendering/retention contracts.

**Acceptance checks:**
- Forged Q&A/recovery commands and native envelopes cannot grant permissions, call workflow approval, change allowedTools or dispatch another session.
- All affected S001/S002/S003 cases, explicit v1 compatibility and committed-prefix regression remain substantive passing tests.
- Corrections stay separate queued messages; normal chat/provider controls/pins/pagination/retry/focus/attachments retain their original semantics.

### 2.17 TASK-dd79c32976299859-s4-t17 — Qualify native recovery execution crashes and owner races

Extend actual filesystem/SQLite/owned-child crash/fault and cross-window execution/control evidence.

**Acceptance checks:**
- Every declared normal/recovery head/queue/control/spawn/receipt/ack boundary is actually reached and preserves complete canonical decisions with no duplicate external execution.
- Independent writers, old/new epochs, owner death/live child, late callbacks and unknown publication retain execution occupancy, current gate and actionable recovery.
- Retain reached-case/cold-reader/raw-digest/platform evidence and confirmed child/group closure; no physical-power-loss claim.

### 2.18 TASK-dd79c32976299859-s4-t18 — Qualify transfer and attachment publication crash recovery

Use the owned crash harness for destination/copy/queue-transfer boundaries and source-retention races.

**Acceptance checks:**
- Actually crash/fault destination head, transfer reservation, each attachment copy/sync, queue commit/receipt/view-switch boundary; cold readers preserve source-or-destination state without lost/duplicate work.
- Concurrent claim/change refuses transfer atomically; staged pins prevent premature eviction/sweep, and destination attachments survive source deletion after completion.
- All children/temp copies/profiles are owned and closed; retained per-boundary hashes and evidence distinguish real native proof from fixture-order checks.

### 2.19 TASK-dd79c32976299859-s4-t19 — Qualify real browser recovery and restoration

Drive the actual nonce shell against real file/queue paths for every normal/recovery state and transfer flow.

**Acceptance checks:**
- Keyboard/pointer/IME/focus, all terminal kinds, saved answers/tabs, readonly recovery and current generation behavior work through normal ready/switch/reload.
- Delayed native operations cross retry deadlines with exact process/write/transfer counts and retained text; every error has actionable recovery and a usable composer.
- Light/dark/high-contrast icon/accessibility/status/transfer mocks match rendered behavior; no memory binding substitutes for storage/queue.

### 2.20 TASK-dd79c32976299859-s4-t20 — Build owned native provider qualification harness

Prepare sequential real-CLI fixtures and evidence accounting for request/outcome/recovery delivery without global configuration changes.

**Acceptance checks:**
- Production adapters/native OAuth/session output and owned fixtures record exact binary/version, native identities, hashes, argv/process receipts and closure without answer/auth logs.
- Explicit native opt-in and serial admission enforce no parallel provider calls; missing auth/binary/quota/capability is blocked evidence, never a skipped pass.
- Harness supports all terminal outcomes, retry/skip/restart/cancel and actual stop/disconnect/reattach while preserving independent approval and no-MCP-reconfiguration constraints.
- Use recorded per-file/run budgets sufficient for the native matrix and actual child closure; MCP notification timeout is not a provider deadline or test verdict.

### 2.21 TASK-dd79c32976299859-s4-t21 — Qualify actual Claude delivery and recovery

Run the full native acceptance matrix through the installed Claude CLI using the owned harness.

**Acceptance checks:**
- Actual mixed Q&A generation, Submit/Reject/Cancel and correction resume the exact origin or explicitly restarted context before queued markers.
- Explicit retry/skip/restart/request-cancel plus owned stop/disconnect/reattach have exact immutable-response/process/order evidence and separate tool permission behavior.
- Retain binary/version/configuration and source-bound results with all children closed; unavailable/ambiguous cases are not qualified.

### 2.22 TASK-dd79c32976299859-s4-t22 — Qualify actual Codex delivery and recovery

Run the full native acceptance matrix through the installed Codex CLI using the owned harness.

**Acceptance checks:**
- Actual mixed Q&A generation, Submit/Reject/Cancel and correction resume the exact origin or explicitly restarted context before queued markers.
- Explicit retry/skip/restart/request-cancel plus owned stop/disconnect/reattach have exact immutable-response/process/order evidence and separate tool permission behavior.
- Retain binary/version/configuration and source-bound results with all children closed; no tool-allowlist assumptions, global MCP changes or skipped qualification.

### 2.23 TASK-dd79c32976299859-s4-t23 — Qualify actual Vibe delivery and recovery

Run the full native acceptance matrix through the installed Vibe CLI using the owned harness.

**Acceptance checks:**
- Actual mixed Q&A generation, Submit/Reject/Cancel and correction resume the exact origin or explicitly restarted context before queued markers.
- Explicit retry/skip/restart/request-cancel plus owned stop/disconnect/reattach use real export/session/process evidence and preserve immutable-response/order/permission behavior.
- Retain binary/version/configuration and source-bound results with all children closed; parser/runtime capability gaps cannot count as a pass.

### 2.24 TASK-dd79c32976299859-s4-t24 — Qualify reference UI and durable acknowledgement latency

Measure actual native browser/file/SQLite integration at prescribed bounds with recovery work included in behavior accounting.

**Acceptance checks:**
- After warmup, >=100trusted edits/40tabs at32questions/32options/exact256KiB components and100historic groups meet p95 input<=100ms/tab<=150ms/durable ack<=500ms.
- Retain raw samples, exact head bytes, source/runtime/machine/filesystem/browser versions and actual disk/queue receipt timings; no memory timing substitution. Include current v2 recovery-ledger head bytes and real queue/control lookups in the measurement.
- Separate delayed faults/provider time and prove recovery/status work does not freeze typing, coalesce away unsaved data or silently weaken budgets.

### 2.25 TASK-dd79c32976299859-s4-t25 — Prepare final authoring readiness and operational recovery guide

Wire the production flag/capability checks and document supported cutover, diagnostics and recovery operation.

**Acceptance checks:**
- Host authoring requires supported protected queue/sc4v2/current lease and qualified installed provider tuple; model/browser cannot enable it.
- Keep production default disabled until complete S004 qualification and human BUILD approval; disabling new authoring still permits supported restore/recovery.
- Guide covers real schema3->4/v1->2 migration, all recovery/transfer controls, data preservation, unavailable capability/ownership diagnosis and explicit activation/install boundary; no raw-file-repair instructions or automatic downgrade.

### 2.26 TASK-dd79c32976299859-s4-t26 — Run final frozen-source qualification critical review and handoff

Bind approved upstreams, full affected normal/recovery/native/browser/crash/performance evidence and BUILD/TESTS before human release approval.

**Acceptance checks:**
- All S004 ac1-ac4 and named task cases map to substantive current evidence; all required affected predecessor/new/native cases ran with zero missing/skipped/cancellation and no unaccepted failures. One explicit handoff exception is authorized by Subho Ghosh's2026-12-20 acceptance: retain run4442999a-d40d-4257-be56-f27b42696e2b's sole fullHostToAck p95 failure503.7626953125ms against500ms (1490/1491 raw passes) as accepted for S004. That exception applies only to this exact measured run and unchanged implementation/test-source bytes, with every other required case passing and original failed logs/qualification retained; this PLAN/evidence-only amendment is not implementation drift. The normal500ms target and future qualification requirements remain. Rerun required native-provider cases serially on final frozen sources after implementation/readiness/runtime changes; earlier unrelated per-task evidence remains historical.
- Canonical backend/native/workspace and extension typechecks/bundle/CSP/import/companion checks pass on exact frozen sources; approve hashes, intentional foundation deltas, logs and child closure verified.
- BUILD begins Epic impact: names s1/s2/s3, records every fix/recovery/transfer/compatibility proof and limitations; no enabled production install, installed-VSCodeGUI, physical-power-loss or exactly-once provider claim without actual proof. Human BUILD approval remains required.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| Q&A gates preserve same-session FIFO and existing cross-session capacity | `t6`, `t10`, `t16`, `t19` |
| Q&A continuation claims are unique epoch-fenced and immune to ordinary message actions | `t7`, `t8`, `t11`, `t17` |
| native producer proof installs pending Q&A without an eligibility gap | `t10`, `t11`, `t17` |
| Submit Reject and Cancel deliver immutable outcomes before queued messages | `t9`, `t11`, `t19`, `t21`, `t22`, `t23` |
| head queue and process crashes never lose outcomes or blindly replay prompts | `t3`, `t7`, `t17`, `t18` |
| protected Q&A schema cutover fences real v3 connections and unverified old processes | `t5`, `t16`, `t17` |
| Q&A restore and delivery status preserve native widget targets and independent approvals | `t14`, `t15`, `t16`, `t19` |
| Claude Codex and Vibe native Q&A outcomes resume the exact originating session | `t20`, `t21`, `t22`, `t23`, `t26` |
| explicit Q&A retry skip restart and request cancellation preserve immutable decisions | `t1`, `t3`, `t9`, `t19`, `t21`, `t22`, `t23` |
| S004 full affected qualification preserves S001 S002 S003 contracts and reference budgets | `t16`, `t24`, `t25`, `t26` |
| Q&A v2 migration and generic saves preserve recovery audit and strict v1 compatibility | `t2`, `t3`, `t4`, `t16`, `t17` |
| Q&A recovery ownership coalesces retries without releasing live execution | `t8`, `t9`, `t14`, `t17`, `t19` |
| recovery head queue and transfer crashes reconcile without duplicate execution | `t17`, `t18`, `t19`, `t26` |
| recovery chat transfer preserves order messages and attachment custody exactly once | `t12`, `t13`, `t18`, `t19` |
| every Q&A failure exposes accessible recovery without disabling the composer | `t14`, `t15`, `t19`, `t25` |

## 4. References

- **[[c4]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S004/LLD.md#3-contract-details`
- **[[c5]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S004/LLD.md#4-data-model-changes`
- **[[c6]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S004/LLD.md#7-error-paths`
- **[[c7]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S004/LLD.md#8-test-strategy`
- **[[c8]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S004/LLD.md#9-migration`
- **[[c9]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S004/LLD.md#5-diagrams`
- **[[c10]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S004/LLD.md#1-epic-impact-analysis`
- **[[c11]]** `stakeholder` `docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T26/disposal-fix/LATENCY-ACCEPTANCE.md` — "host-to-ack latency measured 503.76 ms p95 - accpt this and continue"
