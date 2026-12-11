<!-- insrc:artifact HLD-dd79c32976299859 -->

# HLD: present-structured-q-chat

## Summary

**Tracker:** [insors-ai/insrc#542](https://github.com/insors-ai/insrc/issues/542)

Agents present structured questions inside chat, with saved drafts and explicit whole-group answers. The host delivers the recorded outcome before that chat’s queued messages and preserves independent tool and workflow approvals. Failed or uncertain delivery offers safe retry, verified stop, deliberate skip or agent-session recovery without changing the accepted answers or leaving the user at a permanent dead end.

## Contents

1. [Problem context](#1-problem-context)
2. [Framework summary](#2-framework-summary)
3. [Architecture shape](#3-architecture-shape)
4. [Diagrams](#4-diagrams)
5. [Shared contracts](#5-shared-contracts)
6. [Story boundaries](#6-story-boundaries)
7. [Non-functional targets](#7-non-functional-targets)
8. [Rollout](#8-rollout)
9. [Alternatives considered](#9-alternatives-considered)
10. [UX](#10-ux)
11. [References](#11-references)

## 1. Problem context

> See **DEF-dd79c32976299859** § 1. Problem

## 2. Framework summary

Choose a host-owned Q&A state machine over the existing provider-neutral chat stream and session queue (a1). The extension host is the sole authority for request identity, validation, acknowledged drafts, terminal user outcomes and delivery. The webview is a projection; the daemon remains outside live chat orchestration. A pure shared TypeScript contract and JSON Schema define the supported dialect. Existing legacy selections and tool permissions retain their contracts. The new widget is enabled for agent authoring only after all four stories qualify. Delivery failures are recoverable through explicit, durable, host-owned recovery actions; no failed Q&A may strand a chat in a permanent blocked state.

## 3. Architecture shape

## Existing integration and proposed ownership
Existing integration points are vscode-plugin/src/chat/cli-adapter.ts, vscode-plugin/src/chat/stream-events.ts, vscode-plugin/src/chat/protocol.ts, vscode-plugin/src/chat/render-registry.ts, vscode-plugin/src/chat/chat-panel.ts, vscode-plugin/src/chat/session-store.ts, vscode-plugin/src/chat/session-file-store.ts, vscode-plugin/src/chat/chat-queue-store.ts and vscode-plugin/src/chat/chat-queue-worker.ts; vscode-plugin/src/extension.ts supplies runtime wiring. S001–S003 now provide qualified contracts, widgets and durable restoration; S004 owns pending live delivery/recovery integration and release. The shared pure contract/validator is src/shared/chat-qa.ts. Proposed private host controller, store adapter and webview renderer live under vscode-plugin/src/chat; exact filenames are fixed by LLD. Shared code imports neither vscode nor daemon/storage/LLM modules. No new cloud calls, daemon agent loop, blocking MCP wait or JetBrains chat client.

## Agent authoring and admission
A new exact assistant-output fence named insrc:qa carries one QaRequestV1 JSON value. Existing insrc:select remains unchanged. Publish the schema and a small example through the chat run's provider-neutral instructions; agents are told to end the turn after one request. This is an output transport, not a new permission or tool authority. S001 owns shared bounded incremental decoding and adapter coverage for Claude, Codex and Vibe; S004 qualifies actual native streams/continuation. Parse only exact top-level unquoted fences in assistant-output segments, never tool results or nested/quoted examples, and only admit after observing the producing turn's terminal and verified process exit. A received valid group can be shown as Preparing until then; Submit is unavailable while the producer can still act. If the turn errors or exit is unverified, preserve the request as nonactionable with a diagnostic, without starting any continuation.
One active unresolved group per chat session. A replay with the same scoped request identity and identical canonical request hash is idempotent. A changed payload under the same id or a second different group while one is pending is diagnosed and cannot replace the first group. Whole invalid/truncated/oversize envelopes never become actionable; bounded diagnostics preserve useful text without leaving an unbounded stream buffer. Fence lengths and source offsets join observer checkpoint state so chunk splits and detached replay preserve identities.

## Question and answer rules
Request types are boolean (explicit Yes/No), single (radio), multiple (checkbox) and text (freeform), with a title, optional explanatory text and ordered questions. Each question explicitly marks required true/false. Feedback is a strict configuration with mode none/comment/alternative: comment permits an optional explanation with a normal answer; alternative permits either a normal answer or an explicit freeform alternative, never both. Text questions cannot configure duplicate feedback. Alternatives are explicit controls, not automatic inference from an empty choice.
Submission validates against the saved immutable question definition. Boolean false is a valid answer. Single requires exactly one known option; multiple requires distinct known ids and declared min/max; text/alternative requires non-whitespace content. Required applies to the selected answer mode; optional unanswered questions are omitted and recorded as omitted ids by the host. Empty optional feedback is omitted. No preselected default counts as a user answer. Ordering, original option labels and canonical ids are retained for history and delivery.
Strict versioned JSON Schema uses closed properties and discriminated oneOf variants, not arbitrary agent-supplied executable schemas. Initial safety bounds:32 questions/group,32 options/choice question,64-character ASCII identifiers,256-character titles/labels,8KiB prompt text/question,16KiB each answer/feedback and256KiB UTF-8 total request or response. Additional properties, duplicate identities, unknown versions, invalid cardinalities and total-size excess are rejected. These are validation bounds, not text truncation. S001 ships schema/type parity fixtures.

## Canonical state and normal chat restoration
Use the versioned qaState aggregate in the existing file-backed chat head, plus stable transcript references for read-only projections. Do not duplicate editable answers in two stores. The host persists immutable request snapshot/hash, scoped identity, revision, draft answers, active tab and optional terminal outcome with delivery state. Draft transitions use a per-session single-writer queue and the existing cross-host file lock; re-read current state under lock and compare expectedRevision. The UI sends changed question values and receives a revisioned saved acknowledgement; local typing stays immediate and older acknowledgements never replace newer dirty text. Update on each meaningful control change, batching same-event updates only; flush on tab change, blur, submit and panel lifecycle. There is no claimed durability before host acknowledgement. Show Saving / Saved / Could not save; failed writes retain local text and prevent false saved/accepted status.
S003 introduces dedicated conditional mutation methods; generic whole-head merge/save must merge Q&A by per-request revisions and immutable terminal precedence, never overwrite it with stale pendingRequests arrays. All stores implement the same contract; S002 can use an in-memory binding before S003's production binding. Durable production launch is gated until S004. A restored chat reads canonical state and regenerates widget projections; request/drafts need no manual recovery. Closing the widget/panel, changing chat, idle aging or daemon restart does not cancel/timeout a Q&A. Exclude Q&A from legacy selection timeout, supersede-on-typed-chat and detach clearing. Acknowledged resolved outcomes never restore actionable controls. Old legacy records keep their original decoding.

## Relationships and compatibility
| Source | Direction and endpoint | Cardinality / ownership | Compatibility |
| ChatSession | owns QaRecord |0..N historic, at most1 unresolved; session host owns mutation |Optional additive head field; older sessions have none |
| QaRecord | owns RequestSnapshot and Questions |exactly1 immutable request,1..32 ordered questions |version and requestHash bind all actions |
| Question | owns ChoiceOption |0 for text/boolean fixed choices,1..32 for single/multiple |ids unique within question |
| QaRecord | owns DraftAnswers |0..1 per question while pending |draft revision never outranks terminal outcome |
| QaRecord | owns TerminalOutcome |0..1; mutually exclusive submitted/rejected/cancelled |immutable; duplicate same resolutionId is idempotent |
| TerminalOutcome | owns DeliveryIntent |exactly1; identified by resolutionId |materializes at most1 queue row by unique key |
| Transcript Q&A row | references QaRecord |one presentation anchor, any restored projections |read-only snapshot fallback for unsupported versions; never actionable |
Webview projections carry no write authority. Unknown/newer Q&A state remains preserved, shown read-only and blocks same-session unsafe continuation; old binaries must not rewrite it. Before enabling authoring, use an additive session/queue reader capability marker so older writers refuse Q&A-bearing sessions/queue admission rather than dropping fields. S003/S004 define and test the exact compatibility marker, matching existing newer-plugin refusal behavior; do not silently downgrade typed outcomes to legacy labels.

## Explicit outcomes and serial continuation
Submit sends final answers and expectedRevision in one targeted command. Host flushes pending draft mutations, validates the full group and durably records the terminal snapshot plus delivery intent in one conditional session mutation before acknowledging success. Reject and Cancel bypass required-answer checks and create distinct outcomes with no answer array; optional rejection/cancellation feedback may be retained only if explicitly entered. A second conflicting resolution is refused; retry of the identical resolutionId returns the existing outcome.
Once a valid request is accepted, the session has a durable Q&A admission barrier independent of a running process lease. The producing queue run can finish as awaiting Q&A after its CLI is verifiably gone, releasing its physical lease without clearing the barrier. Typed chat still goes through normal queue admission and keeps FIFO order; it never supersedes Q&A. At resolution, the canonical head's delivery intent is a durable outbox. Reconciliation inserts a unique internal Q&A-continuation queue item keyed by resolutionId; a crash between head commit and SQLite insertion is repaired by idempotent insertion. No atomic transaction spanning head files and SQLite is assumed.
The queue admits only the matching internal continuation across the Q&A barrier, after taking the existing session/process lease and re-reading the head's current outcome. Other ordinary messages remain blocked. The continuation contains a versioned typed response, request hash and original question/label snapshot (or a retained provider prompt reference proven equivalent); it resumes the original native session/provider and never becomes an unrelated ordinary turn. Before spawn it persists a launch intent and queue attempt token, then records observed process identity and eventual terminal outcome. Terminal success clears this barrier and permits ordinary queued messages serially. If continuation produces a new Q&A, replace the barrier only with that newly admitted request, keeping queued chat behind it.
Crash before delivery intent is committed leaves the group pending. A committed ready intent safely materializes its unique queue row. A launch intent without proof whether the provider accepted the prompt is delivery-unknown: do not auto-resend or unblock queued chat; show an actionable diagnostic and allow explicit human retry/cancel of delivery, keeping the submitted answer immutable. Proven pre-spawn failure can retry; post-spawn/observation-loss uses existing replayUnsafe policy and process-exit proof. This is at-most-one automatic dispatch plus visible uncertainty, not a claim of exactly-once provider execution.
No overlapping agent interaction means no second active turn or Q&A continuation in the same existing queue/session concurrency scope; this epic does not add a global lock across unrelated chats. Existing repository/session queue mode remains authoritative. Q&A outcome is delivered before messages sent while it was pending. Rejection/cancellation notifies the agent through the same serialized outcome path.

## UX
Render one inline chat widget anchored to its originating assistant turn. Single-question widgets omit tabs. Groups have a horizontally scrollable keyboard-operable tablist with short labels, required indicators and unanswered/complete/error states. Only one question panel is shown at a time, with prompt/context above radio/checkbox/Yes-No/text controls and agent-configured feedback below. Footer inside the widget shows progress and Saving/Saved/error state plus Submit answers, Reject and Cancel; actions remain visible within the widget when its content scrolls. Global chat composer stays usable and queued messages remain visible in the existing outbox.
Selections, typing and tab changes never submit. Invalid Submit focuses the first invalid required question; errors stay inline and drafts remain. After a terminal outcome show an expandable read-only answer summary with Submitted/Rejected/Cancelled and a separate delivery status (Queued/Sending/Delivered/Needs attention). Follow-up corrections use ordinary chat. Action buttons are icon-only: Send/Submit answers uses a send icon, Reject uses a circle-slash icon, and Cancel uses a close icon. Use monochrome vector icons inheriting the active VS Code theme foreground; each button retains a descriptive tooltip and accessible name, keyboard focus ring and visible hover/disabled states. Question tabs retain descriptive text labels because they are navigation, not action buttons. No additional editor view or modal is introduced. HLD UX companion is a static state/layout explanation, not proof of a functioning widget.

## Authority boundary
Generic Q&A carries answers only. It cannot mint tool grants, approve artifacts or invoke insrc_workflow_approve. UI action targets bind repoKey, sessionId, originTurnId, requestId, requestHash and viewGeneration; terminal commands additionally bind expectedRevision and host-recognized resolutionId. File locks and queue lease tokens provide server-side ownership; ids from the model/webview are not trusted ownership. Render prose as escaped text or existing sanitized markdown; never interpret agent HTML, script, command handlers or external asset URLs. Do not log freeform answer bodies. Same-schema state transitions are deterministic and tested without LLM calls.

Host-internal admission, activation and delivery mutations use sc2's separate host port; they are not webview commands. Ownership tokens are injected by the current queue/session owner and never accepted from model payloads. The renderer serializes one revisioned draft mutation in flight, coalesces newer local edits, and rebases still-dirty edits onto a newer canonical revision after a conflict. It never replaces locally newer text with an older acknowledgement. Terminal commands wait for that drain and validate final answer values against the canonical immutable request. Dedicated admission rejects invalid source proof or scope; a projection's Preparing state is nonactionable until host activation.

## Mandatory recovery and continued chat usability
A failed, timed-out or uncertain Q&A interaction MUST have a supported recovery path. There is no permanent dead-end blocked state and no requirement to repair raw files or abandon the product. Failure may pause unsafe automatic dispatch, but the composer and queued drafts remain usable and the user can always reach a targeted recovery action. Bounded automatic retries are allowed only for proven pre-dispatch/no-child failures; post-dispatch ambiguity never causes an automatic duplicate prompt.

Recovery actions are distinct: Retry delivery resends the same immutable outcome as a new explicitly authorized attempt; Stop and recover verifies termination of the owned process before recovery; Skip delivery and continue records deliberate non-delivery and releases the matching queue gate without claiming Delivered; Restart agent session keeps the chat and accepted decision but explicitly creates a fresh native session after proving the old process ended. Cancelling an unanswered request records a cancelled outcome; it never changes an already submitted/rejected/cancelled decision. Corrupt/unreadable storage keeps unsaved text recoverable with copy/export and retry/reopen controls; no UI claims a committed recovery until durable acknowledgement.

If a prior process cannot be observed or stopped safely, show live progress, retry inspection/stop and an explicit Recover in a new chat action. That action creates a separate owned chat/native session, retains the original audit/history and moves only explicitly selected, never-started queued messages through an idempotent transfer receipt. It does not share/resume the uncertain old native session or silently transfer already-running work. This is a supported in-product escape, not an invisible permanent lock or a claim the old process ended. The old unresolved work stays quarantined with recovery controls and cannot dispatch automatically.

All recovery commands bind the full Q&A identity, expected revision, originating resolution when present, current view/queue ownership and a unique recoveryId. User gestures supply intent only. The host independently obtains process/lease proof and a scoped authorization receipt. Duplicate recoveryId is idempotent, conflicting actions/stale epochs fail without new dispatch, and failure while recovering leaves retry/status/alternative recovery controls available. A recovery timeout is not cancellation of the actual operation. Late callbacks from an old attempt cannot clear a newer gate or overwrite its receipt. No recovery grants a tool permission or workflow artifact approval.

The canonical head atomically records each delivery-changing recovery event with the resulting current delivery state. Status inspection does not mutate delivery. Stop controls retain process evidence without implying permission to resend; the user still chooses the delivery disposition. Recovery into a new chat uses a durable scoped transfer receipt and does not rewrite an uncertain old head. Original terminal response bytes/hash/resolutionId never change. Preserve prior delivery-attempt and recovery audit evidence; a successful new attempt is distinct from the failed/uncertain original. ready/launch-intent/running/completed remain normal delivery states. blocked becomes a recoverable needs-attention state; only the dedicated human-authorized recovery mutation may leave it. skipped is a separate terminal delivery disposition, never completed. Before a request has an immutable terminal, cancellation uses the same proof/CAS discipline; invalid staged envelopes may be discarded without fabricating a canonical request.

Canonical recovery records use QaSessionStateV2(version2, minimumQaReader2), with version1 records accepted only by explicit legacy decoding and upgraded under the existing physical lock before any recovery write. A migration keeps requests, drafts, terminal response bytes and transcript rows intact, starts recoveryEvents empty and preserves S003 committed-prefix checks, root pinning, fsync and generic-save protection. New metadata cannot disappear on an ordinary save. Existing reader1 writers must refuse version2 instead of normalizing it. The protected Q&A queue cutover is schema4 from actual production schema3; epoch-fenced gates, unique logical outcomes and per-attempt receipts reconcile file/SQLite commits without a fictitious joint transaction. Capacity remains6 across chats and one active lease per session.

This is approved-HLD contract evolution to be delivered and requalified within S004, not retroactive qualification of changed sources by S001–S003 approvals. Contract ownership remains at the existing dependency ancestors; S004 consumes the revised contracts and owns their release integration/migration. Completed predecessor artifacts/evidence remain historical baselines. S004 must explicitly record and test intentional shared-contract deltas and all affected consumers before production authoring can be enabled.

## 4. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 5. Shared contracts

### 5.1 sc1: Versioned Q&A request and response vocabulary

**Owner Story:** `s1`
**Consumed by:** `s2`, `s3`, `s4`

**Purpose:** The single pure contract/schema/validator and answer semantics shared by all stories; proposed src/shared/chat-qa.ts, with exported JSON Schema and type/schema parity fixtures. Host validates both live and restored data.

**Interface sketch (type-level):**

```
type FeedbackMode = 'none' | 'comment' | 'alternative';
interface QaOption { id: string; label: string; description?: string | undefined }
interface QaBase { id: string; title: string; prompt: string; required: boolean }
type QaQuestion = (QaBase & { type: 'boolean'; feedback: FeedbackMode }) | (QaBase & { type: 'single'; options: readonly QaOption[]; feedback: FeedbackMode }) | (QaBase & { type: 'multiple'; options: readonly QaOption[]; minSelections: number; maxSelections: number; feedback: FeedbackMode }) | (QaBase & { type: 'text' });
interface QaRequestV1 { version: 1; id: string; title: string; description?: string | undefined; questions: readonly QaQuestion[] }
type QaValue = { type: 'boolean'; value: boolean } | { type: 'single'; optionId: string } | { type: 'multiple'; optionIds: readonly string[] } | { type: 'text' | 'alternative'; text: string };
interface QaAnswer { questionId: string; value: QaValue; comment?: string | undefined }
type QaOutcome = { kind: 'submitted'; answers: readonly QaAnswer[]; omittedQuestionIds: readonly string[] } | { kind: 'rejected' | 'cancelled'; feedback?: string | undefined };
interface QaResponseV1 { version: 1; resolutionId: string; requestId: string; requestHash: string; outcome: QaOutcome }
interface QaValidationIssue { questionId?: string | undefined; property: string; code: string; message: string }
```

### 5.2 sc2: Revisioned request aggregate and conditional mutation port

**Owner Story:** `s1`
**Consumed by:** `s2`, `s3`, `s4`

**Purpose:** Canonical state and mutation type contract established in S001; S002 consumes a memory binding and S003 owns production persistence binding. All mutations revalidate identity/revision under the current session owner/lock. No generic save may replace a resolved outcome. Recovery is a dedicated host-authorized conditional operation; an absorbing blocked state is no longer the complete contract. Original response immutability remains absolute.

**Interface sketch (type-level):**

```
interface QaIdentity { repoKey: string; sessionId: string; originTurnId: string; requestId: string; requestHash: string }
interface QaDraft { answers: readonly QaAnswer[]; activeQuestionId: string }
interface QaTerminal { resolutionId: string; at: string; response: QaResponseV1 }
interface QaRecord { identity: QaIdentity; request: QaRequestV1; revision: number; phase: 'preparing' | 'pending' | 'resolved' | 'blocked'; draft: QaDraft; terminal?: QaTerminal | undefined; delivery?: QaDelivery | undefined }
interface QaMutationTarget { identity: QaIdentity; expectedRevision: number; viewGeneration: number }
type QaMutation = { kind: 'patch-draft'; target: QaMutationTarget; questionId: string; answer: QaAnswer | null; activeQuestionId: string } | { kind: 'resolve'; target: QaMutationTarget; resolutionId: string; outcome: QaOutcome };
type QaMutationResult = { ok: true; record: QaRecord; savedRevision: number } | { ok: false; code: 'stale' | 'invalid' | 'not-owner' | 'storage' | 'unsupported'; current?: QaRecord | undefined; issues?: readonly QaValidationIssue[] | undefined };
interface QaStore { read(identity: QaIdentity): Promise<QaRecord | undefined>; mutate(command: QaMutation): Promise<QaMutationResult> }
interface QaProducerProof { originTurnId: string; nativeSessionId: string; terminalObserved: boolean; processExitVerified: boolean }
type QaHostMutation = { kind: 'admit'; identity: QaIdentity; request: QaRequestV1; proof: QaProducerProof } | { kind: 'activate'; identity: QaIdentity; expectedRevision: number; proof: QaProducerProof } | { kind: 'delivery-transition'; identity: QaIdentity; expectedRevision: number; resolutionId: string; next: QaDelivery; ownershipToken: string };
type QaRecoveryAction = 'retry-delivery' | 'skip-delivery' | 'restart-session' | 'cancel-request';
interface QaRecoveryRequest { identity: QaIdentity; expectedRevision: number; recoveryId: string; action: QaRecoveryAction; resolutionId?: string | undefined; expectedAttemptId?: string | undefined }
interface QaRecoveryProof { authorizationId: string; ownershipToken: string; processProofRef: string }
interface QaRecoveryEvent { recoveryId: string; identity: QaIdentity; action: QaRecoveryAction; at: string; resolutionId?: string | undefined; priorAttemptId?: string | undefined; nextAttemptId?: string | undefined; bindingHash?: string | undefined }
type QaRecoveryCommit = { kind: 'recover'; request: QaRecoveryRequest; proof: QaRecoveryProof };
interface QaHostStore extends QaStore { commitHost(command: QaHostMutation | QaRecoveryCommit): Promise<QaMutationResult> }
```

### 5.3 sc3: Targeted widget projection and action protocol

**Owner Story:** `s2`
**Consumed by:** `s3`, `s4`

**Purpose:** One protocol between host/controller and inline renderer, including draft acknowledgements, terminal actions and read-only restore projections. S002 owns it; S003 adds durable binding and S004 delivery status without changing answer semantics. S004 release integration adds targeted recovery intent/status to the existing widget/outbox surfaces; normal question and terminal commands keep their semantics.

**Interface sketch (type-level):**

```
type QaRecoveryControl = QaRecoveryAction | 'check-status' | 'stop-and-recover' | 'recover-new-chat';
interface QaViewTarget { repoKey: string; sessionId: string; originTurnId: string; requestId: string; requestHash: string; viewGeneration: number }
type QaOrdinaryClientAction = { type: 'qa-draft'; target: QaViewTarget; expectedRevision: number; editId: string; questionId: string; answer: QaAnswer | null; activeQuestionId: string } | { type: 'qa-resolve'; target: QaViewTarget; expectedRevision: number; resolutionId: string; outcome: QaOutcome };
interface QaRecoveryView { status: 'available' | 'checking' | 'stopping' | 'saving' | 'failed'; actions: readonly QaRecoveryControl[]; message: string; recoveryId?: string | undefined }
interface QaRecoverAction { type: 'qa-recover'; target: QaViewTarget; expectedRevision: number; recoveryId: string; action: QaRecoveryControl; resolutionId?: string | undefined; expectedAttemptId?: string | undefined }
interface QaRecoveryStateMessage { type: 'qa-recovery-state'; target: QaViewTarget; expectedRevision: number; recovery: QaRecoveryView }
interface QaProjection { target: QaViewTarget; record: QaRecord; editable: boolean; saveState: 'saving' | 'saved' | 'error'; issues: readonly QaValidationIssue[] }
interface QaDraftAck { type: 'qa-ack'; target: QaViewTarget; editId: string; savedRevision: number }
interface QaStateMessage { type: 'qa-state'; projection: QaProjection }
type QaClientAction = QaOrdinaryClientAction | QaRecoverAction;
```

### 5.4 sc4: Persisted Q&A session capability and compatibility

**Owner Story:** `s3`
**Consumed by:** `s4`

**Purpose:** S003 owns storage capability/version and aggregate binding; S004 consumes it for gate admission and delivery. Request state belongs to the chat session head; transcript rows reference immutable snapshots, not a second editable draft store. Recovery writes require version2/minimumQaReader2 and append-only recovery events, with explicit lossless v1 migration and old-reader refusal. S004 qualifies these release deltas across all storage/generic-save consumers.

**Interface sketch (type-level):**

```
interface QaSessionStateV1 { version: 1; minimumQaReader: 1; records: readonly QaRecord[] }
interface QaSessionStateV2 { version: 2; minimumQaReader: 2; records: readonly QaRecord[]; recoveryEvents: readonly QaRecoveryEvent[] }
interface QaSessionExtension { qaState?: QaSessionStateV1 | QaSessionStateV2 | undefined }
interface QaTranscriptRef { role: 'qa'; at: string; identity: QaIdentity; requestSnapshot: QaRequestV1; terminalSnapshot?: QaTerminal | undefined }
interface QaReadCapability { supportedVersion: 1 | 2; safeToMutate: boolean; reason?: string | undefined }
```

### 5.5 sc5: Delivery intent and session queue barrier

**Owner Story:** `s1`
**Consumed by:** `s2`, `s3`, `s4`

**Purpose:** S001 owns the cross-cutting lifecycle vocabulary; S004 implements its queue/delivery integration. S002/S003 can display/persist status without creating provider calls. Durable outbox to unique queue item reconciles file/SQLite writes without pretending they are atomic. Unique logical outcomes own distinct authorized delivery attempts. Recoverable blocked status and explicit skipped disposition preserve audit and safe queue progress.

**Interface sketch (type-level):**

```
type QaDeliveryV1 = { state: 'ready'; resolutionId: string } | { state: 'launch-intent'; resolutionId: string; attemptId: string } | { state: 'running'; resolutionId: string; attemptId: string; continuationTurnId: string; pid: number; startedAt: number } | { state: 'completed'; resolutionId: string; continuationTurnId: string } | { state: 'blocked'; resolutionId: string; reason: 'delivery-unknown' | 'failed' | 'unsupported'; message: string };
interface QaQueueBarrier { identity: QaIdentity; resolutionId?: string | undefined; reason: 'pending' | 'delivery' | 'blocked' }
interface QaContinuationItem { kind: 'qa-continuation'; key: string; identity: QaIdentity; resolutionId: string; response: QaResponseV1; providerSessionId: string }
interface QaDispatchEligibility { allowed: boolean; barrier?: QaQueueBarrier | undefined; reason?: string | undefined }
type QaDelivery = QaDeliveryV1 | { state: 'skipped'; resolutionId: string; recoveryId: string; at: string };
interface QaDeliveryAttempt { key: string; attemptId: string; recoveryId?: string | undefined; bindingHash: string; state: 'reserved' | 'spawned' | 'completed' | 'failed' | 'unknown' | 'skipped' }
interface QaRecoveryTransfer { recoveryId: string; fromSessionId: string; toSessionId: string; queuedMessageKeys: readonly string[] }
```

## 6. Story boundaries

### 6.1 Story STORY-dd79c32976299859-s1

**Owns:** `sc1`, `sc2`, `sc5`

Pure schema/type vocabulary, deterministic validation/transitions, bounded assistant-envelope decoding and provider-neutral authoring instructions; legacy marker compatibility fixtures. No production question authoring is enabled until the full epic qualifies. Memory mutation binding establishes the consumer contract; physical durable storage and provider continuation are downstream.

### 6.2 Story STORY-dd79c32976299859-s2

**Owns:** `sc3`
**Depends on:** `sc1`, `sc2`, `sc5`

Inline renderer, tab navigation, controls, requiredness/error/focus behavior, explicit group resolution and immutable summary; draft edit/ack reconciliation against the memory port. Its UI implementation and DOM helpers remain private. Production authoring remains gated pending durable storage and serial delivery.

### 6.3 Story STORY-dd79c32976299859-s3

**Owns:** `sc4`
**Depends on:** `sc1`, `sc2`, `sc3`, `sc5`

File-backed conditional mutations, session head merging under lock, normal restore/rehydration, reference projections, stale-window conflicts, preserved unknown-version data and older-writer refusal. No CLI dispatch is implemented here.

### 6.4 Story STORY-dd79c32976299859-s4

**Depends on:** `sc1`, `sc2`, `sc3`, `sc4`, `sc5`

Queue barrier, unique internal outcome continuation, reconciliation and process/delivery proofs, native-provider qualification, final authoring enablement and end-to-end compatibility. It preserves existing queue concurrency scope, tool-permission authority and workflow approval gates. Mandatory explicit recovery, canonical recovery audit, version2 storage compatibility, targeted recovery commands/status and all affected shared-contract migration/consumer qualification belong to S004 release integration under this revised HLD. Shared answer semantics and existing predecessor ownership remain unchanged; no permanent failure fence is a supported endpoint.

## 7. Non-functional targets

- **Performance:** At the32-question/32-option and256KiB bounds, require native UI input-to-paint p95<=100ms and tab-switch p95<=150ms on recorded reference hardware after warmup; host save acknowledgement p95<=500ms under uncontended normal local storage. Rendering is immediate and independent of disk/provider work; slow storage shows Saving rather than blocking typing. Validate changed draft questions incrementally, full group only on resolution. Measure with at least100 trusted edits and40 tab transitions across representative boolean/radio/checkbox/text widgets; no LLM time included in these UI figures.
- **Security:** Closed versioned schemas, bounded UTF-8 payloads, untrusted ids/text, escaped/sanitized rendering, no script/HTML/actions in agent payload, strict target/revision/lease ownership, no approval/tool-grant side effects. Keep freeform answer bodies out of logs. Retain CLI OAuth/subscription paths and existing process sandbox/permissions; this widget adds no new authority. Recovery requires host-verified scope, epoch and process proof; only explicit recovery can authorize a new uncertain-delivery attempt. No inferred human consent or generic Retry alias; retain no-overlap and all independent approval gates.
- **Observability:** Structured events cover request admission, draft saved/failed, rejected stale actions, terminal outcome, barrier state, queue reconciliation, launch intent/process receipt and terminal delivery. Record identity hashes, revision, resolutionId and reason codes, never answer text. Distinguish user pending, committed outcome waiting to send, live continuation and delivery unknown in UI/outbox. Record each recoveryId/action/attempt/disposition without answer bodies. Distinguish delivered, skipped, retrying and needs-attention; every nonterminal recovery failure exposes retry/status/escape actions.
- **Durability:** Acknowledge drafts only after conditional file mutation succeeds under the session file lock; S003 must qualify atomic replacement plus file and containing-directory synchronization before claiming abrupt-host-loss persistence. Normal close/reopen and daemon restart restore saved state automatically. Commit immutable outcome and delivery intent together before success acknowledgement. SQLite unique continuation key reconciles separately; crash fault injection covers each boundary. Unsupported state stays read-only/preserved and blocks unsafe continuation; no exactly-once external execution claim. Recovery state/event and resulting delivery disposition commit atomically in version2 canonical head; persist new provider binding before referenced recovery commit and reconcile via stable hashes. skipped is not delivery success. Migration and interrupted recovery retain all old evidence and current operation ownership.

## 8. Rollout

**Phase A — question contracts**

**Stories:** `s1`
**Flag:** `insrc.chat.structuredQa.enabled`

Establish sc1/sc2/sc5 plus schema parity and legacy-envelope behavior before any consumer. Run decoder/validator/state-machine tests without enabling production requests.

**Backward compat:** No schema migration, no existing marker reinterpretation and no provider permission changes; qa authoring remains disabled.

**Phase B — navigable answer widget**

**Stories:** `s2`
**Flag:** `insrc.chat.structuredQa.enabled`

Use the foundational contracts with a memory-store binding to qualify tabs, configured controls, validation, explicit resolution and save-ack behavior.

**Backward compat:** Widget is test-only until durable production integration; existing selections, composer, outbox and artifact panes remain functional.

**Phase C — normal durable chat state**

**Stories:** `s3`
**Flag:** `insrc.chat.structuredQa.enabled`

Bind revisioned mutation to file-backed session locking, restore pending drafts/immutable outcomes and qualify stale/cross-window behavior.

**Backward compat:** Readers preserve unsupported Q&A records read-only. This is preparatory code only; no production Q&A-bearing head is written before Phase D's protected queue cutover. A new head flag alone cannot make old binaries safe.

**Phase D — delivery and recovery**

**Stories:** `s4`
**Flag:** `insrc.chat.structuredQa.enabled`

S004 integrates live delivery plus explicit recovery under the revised shared contracts. Qualify safe retry, verified stop/reattach, cancel unanswered request, deliberate skipped delivery, agent-session restart and recovery-chat escape with duplicate recoveryId/CAS, crash and queued-message transfer tests. Requalify every changed pure/memory/durable/protocol/UI consumer and actual Claude/Codex/Vibe paths before enabling production authoring.

**Backward compat:** Before first production request, perform a protected queue schema/capability cutover using existing newer-plugin refusal and per-transaction version guards, plus writer-fencing triggers as needed. Require positively quiescent old extension hosts/sessions and no legacy lease/process before cutover; do not kill unrelated sessions. If presence/ownership cannot be proved, refuse enablement with close-other-windows/reload guidance. Recheck schema on queue writes and preserve source session files. Older versions cannot be offered read/write access to Q&A-bearing heads; downgrade is blocked until no live Q&A/delivery remains and an explicit supported export/rollback path is chosen. Disabling authoring still allows restoring and resolving existing supported Q&A. Recovery requires QaSessionStateV2/minimumQaReader2 and a lossless locked v1 migration; old readers preserve/refuse v2. Schema4 queue fencing starts from current production schema3. Preserve historical S001-S003 approvals/evidence and explicitly qualify new source deltas under S004; do not silently reinterpret old qualification. No zero-downtime claim while old hosts/processes have not quiesced. A failing provider/capability/storage offers visible recovery/copy/status actions, not a permanent dead-end.

**Ordering rationale:** Approved story order s1 -> s2 -> s3 -> s4 respects all dependencies. sc1/sc2/sc5 belong to foundational s1, sc3 to s2, sc4 to s3; every consumer is transitively downstream. S002 demonstrates UI against memory contracts; complete production authoring is withheld until S004, avoiding a misleading partial release. Layout mocks and generated sequence are attached to HLD for assessment; S002 LLD adds detailed native-theme states. Recovery is a governed HLD back-flow: contract ownership/dependency ancestors remain unchanged, and S004 release integration delivers the approved compatibility evolution. Human approval of revised HLD precedes S004 LLD rebase/approval, PLAN and build.

**Risky bits**

| Area | Why | Mitigation |
| :--- | :--- | :--- |
| Uncertain external execution and repeated recovery actions | CLI prompt acceptance and file/SQLite commits cannot form one exactly-once transaction; a user can retry from multiple views while an old process survives. | Persist launch/recovery IDs, immutable decision and per-attempt receipts; require current revision/epoch and independently verified process evidence. Only explicit recovery authorizes a new attempt. Record skipped separately from delivered, preserve old audit, maintain actual-work serialization through timeout and present stop/status/retry or new-chat escape. |
| Reader/writer compatibility and corrupted storage | Version1 parsers cannot understand skipped/recovery records and an older queue worker can bypass eligibility. Corruption cannot be repaired by inventing prior content. | Protected schema4 cutover plus positive old-host/CLI quiescence; lossless v1->v2 head migration/minReader2, generic-save/root/committed-prefix guards, backup/dir synchronization and no downgrade. Preserve unreadable raw evidence; provide retry, export/copy and supported recovery into fresh verified storage/session. |
| Recovery usability without authority escalation or new dead-ends | A permanent blocked delivery strands chat; a generic Retry or timeout release can duplicate an action, clear a new gate or imply that skipping delivered the response. | Icon-only accessible controls explicitly distinguish Retry delivery, Stop and recover, Skip delivery and continue, Restart agent session, Cancel unanswered request and Recover in a new chat. Keep composer/drafts/queued messages visible, show actual operation progress/results, and test every failure state has an actionable recovery path. Preserve independent tool/approval gates; never auto-move running work or change an accepted decision. |

## 9. Alternatives considered

### 9.1 a1: Host-owned Q&A state machine over existing chat transport — **CHOSEN**

Keep the widget in chat while its host validates, persists and serializes every Q&A transition.

A provider-neutral versioned question contract feeds the existing assistant-stream normalization and chat rendering paths. The VS Code chat host owns request admission, draft updates, terminal outcomes and delivery intent, backed by existing session-file locking and serial queue admission. The webview renders validated projections and sends targeted actions; it owns no agent authority.

Agents emit an explicit structured assistant-output envelope, extending the existing selection-marker pattern without changing provider authentication or adding blocking MCP calls. A complete request is persisted and presented; continuation occurs only after a recorded explicit user outcome and verified end of the producing CLI turn. Immutable outcome and delivery state support normal restoration without duplicate continuation.

Recovery is an explicit host-owned state machine: retain immutable user decisions, record delivery attempts and human recovery separately, and provide safe retry, verified stop/reattach, deliberate skip and fresh-session recovery. Failure pauses automatic dispatch only while a recovery action is available; no absorbing failure state strands a chat.

**Pros:**
- Fits the existing live chat host, provider adapters and session queue instead of moving agent orchestration into the daemon's minimal registry.
- One canonical host validator protects both live and restored requests; stale views cannot overwrite resolved outcomes.
- Q&A outcome delivery can remain part of the originating queued interaction, ahead of ordinary queued chat.

**Cons:**
- Requires dedicated conditional session mutations and continuation receipts; existing generic save/selection paths are insufficient.
- Each supported provider needs proof that normalized final assistant output reaches the new envelope decoder and that continuation preserves its session.

**Cost estimate:** L

### 9.2 a2: Daemon-owned request broker with MCP publish and response retrieval

Move Q&A persistence and waiting to a daemon broker that agents call through MCP.

Agents call a new MCP surface to publish typed question requests; the daemon stores requests and answers and pushes them to the active IDE client. The IDE remains a renderer and submits outcomes to the daemon. Agents retrieve the eventual answer through a separate continuation or polling interaction.

This centralizes Q&A across hosts, but the current live chat session identity and queue live in the VS Code extension. The broker therefore needs a new trustworthy association between MCP connection, producing agent run and native chat session, plus coordinated restart and queue exclusion across both processes. A blocking MCP wait would be unsuitable for long human pauses, so the design still needs resumable delivery.

**Pros:**
- Offers a central future integration surface for additional clients.
- Daemon survival can retain requests independently of the VS Code host process.

**Cons:**
- Adds a new persistence and correlation boundary while live chat already persists pending requests locally.
- MCP request completion does not itself block the extension chat queue; cross-process exclusion and delivery must be newly coordinated.
- Introduces publish/poll continuation and timeout behavior beyond the existing assistant-output integration.

**Cost estimate:** L

**Rejected because:** Adds cross-process orchestration without removing file/queue/provider uncertainty or recovery obligations; broader than required.

### 9.3 a3: Webview-owned forms with chat-text submission

Render structured forms in the browser and flatten results into an ordinary queued chat message.

The assistant emits form configuration and the webview builds tabs and answer controls, retaining drafts in browser state. Submit serializes selected labels and freeform feedback into a new ordinary message, reusing the existing composer path.

This minimizes initial host changes but leaves durable identity, cross-window conflict resolution and continuation ordering outside the form's owner. A browser-state restore cannot prove whether an earlier response reached the agent, and sending the result as ordinary queued text lets intervening messages overtake it. Meeting the full contract would require turning this into a host-owned design.

**Pros:**
- Can demonstrate question layout with few host changes.
- Uses current ordinary chat message submission for basic single-session prototypes.

**Cons:**
- Browser state alone cannot preserve acknowledged drafts or immutable resolution across host restart and stale views.
- An ordinary queued response cannot guarantee priority over messages sent while the form was pending.
- Without host validation a forged or stale UI action can bypass requiredness or target the wrong request.

**Cost estimate:** M

**Rejected because:** Does not satisfy serial ordering, immutable restore or authoritative human recovery. Making it correct converges to a1.

## 10. UX

- [UX mock](./ux-mock.html)

## 11. References

- **[[c1]]** `analyze-bundle` `s1.analyzeBundles[0]` — "Analyzer symbol/data-model/usage/text/test/file profiles located shared QaHostStore/QaProducerProof/QaContinuationItem, createChatPanelHost, createSessionQueueWorker and sessionQueueWait. Graph caller"
- **[[c2]]** `analyze-bundle` `s1.analyzeBundles[1]` — "Multi-turn analyzer located deliveryAllowed in pure reference and durable file bindings, QaClientAction/QaProjection in widget protocol, TurnProcess in CLI adapter and reader validation in qa-session-"
- **[[c3]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/DEF.md`
- **[[c4]]** `stakeholder` `User decision in this conversation, 2026-12-11` — "chat shouldn't get blocked for any reason, there has to be a proper recovery"
- **[[c5]]** `code` `src/shared/chat-qa-state.ts:58`
- **[[c6]]** `code` `vscode-plugin/src/chat/qa-widget-protocol.ts:10`
- **[[c7]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/qualification.json`
- **[[c8]]** `step-output` `s4`
- **[[c9]]** `step-output` `s5`
- **[[c10]]** `convention` `AGENTS.md`

## Citations

- **[[c1]]** `analyze-bundle` `s1.analyzeBundles[0]` — "Analyzer symbol/data-model/usage/text/test/file profiles located shared QaHostStore/QaProducerProof/QaContinuationItem, createChatPanelHost, createSessionQueueWorker and sessionQueueWait. Graph caller"
- **[[c2]]** `analyze-bundle` `s1.analyzeBundles[1]` — "Multi-turn analyzer located deliveryAllowed in pure reference and durable file bindings, QaClientAction/QaProjection in widget protocol, TurnProcess in CLI adapter and reader validation in qa-session-"
- **[[c3]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/DEF.md`
- **[[c4]]** `stakeholder` `User decision in this conversation, 2026-12-11` — "chat shouldn't get blocked for any reason, there has to be a proper recovery"
- **[[c5]]** `code` `src/shared/chat-qa-state.ts:58`
- **[[c6]]** `code` `vscode-plugin/src/chat/qa-widget-protocol.ts:10`
- **[[c7]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/qualification.json`
- **[[c8]]** `step-output` `s4`
- **[[c9]]** `step-output` `s5`
- **[[c10]]** `convention` `AGENTS.md`
