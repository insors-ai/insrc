<!-- insrc:artifact LLD-dd79c32976299859-s3 -->

# LLD: STORY-dd79c32976299859-s3 — Restore unfinished answers and preserve submitted decisions

## Summary

**Epic:** `present-structured-q-chat`
**HLD base run:** `wf-1796571249933-9yx9h5`
**HLD effective hash:** `9521208c7dee...`
**Tracker:** [insors-ai/insrc#566](https://github.com/insors-ai/insrc/issues/566)

Persist acknowledged Q&A drafts and immutable decisions in the existing chat-session head so normal reopening restores progress automatically. Conditional file mutations share session locking, preserve unknown state and acknowledge only after durable publication. Reuse S001/S002 contracts and UI; provider delivery and final authoring enablement remain with S004.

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

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`

S001 is approved/built: pure closed schema/type/validator contracts sc1, revisioned memory QaHostStore sc2 and delivery vocabulary sc5; stable identity/canonical request hashing, immutable terminal+ready intent, one unresolved record, session-wide historical resolution uniqueness, idempotent same-record resolution and defensive copies must hold after restore. Decoder candidate/checkpoint support remains opt-in and confers no admission authority. S001 qualified 779 tests/20files, pure browser boundary; S002 hash-checks all four shared sources unchanged. S002 is approved complete after critical corrections: sc3 strict targeted envelopes, memory-injected controller/renderer, per-view queued ownership latch, settled storage-refused versus unknown thrown/deadline fence, coalesced identical pending draft/terminal retries and stable frozen navigation. S003 must preserve these exact meanings: typed storage refusal MUST prove no logical write, ambiguous publication must throw/report uncertainty; never acknowledge before durable completion. Restore must provide trusted initial snapshots with a fresh owned target, dispose old controllers, render historic terminal snapshots nonactionably and avoid resetting dirty overlays from an old generation. Keep all required suites and real-browser coverage including 2.3second retry races; S002 final qualification a572d9f8 binds source25ffa07bc, 967/967 across29files. Browser/local memory performance is not disk qualification; host save p95<=500ms needs new file-bound evidence. Both stories disclose chat-panel-only forced exit; no natural handle disposal or installed VSCode/native provider qualification. Preserve S002 icon-only native-theme UX and sc3 component/Unicode budgets. S003 adds sc4 production storage binding/restore, not alternate answer vocabulary, schema semantics, authoring cutover or provider delivery. S004 retains queue/protected compatibility cutover, quiescent old-host proof, provider process/delivery and final enablement; no claim that an additive optional marker can force pre-feature binaries to refuse writes.

**Sources:**
- docs/epics/present-structured-q-chat-E20261206dd79c329/S001/LLD.md
- docs/epics/present-structured-q-chat-E20261206dd79c329/S001/BUILD.md
- docs/epics/present-structured-q-chat-E20261206dd79c329/S001/TESTS.md
- docs/epics/present-structured-q-chat-E20261206dd79c329/S001/evidence/qualification.json
- docs/epics/present-structured-q-chat-E20261206dd79c329/S002/LLD.md
- docs/epics/present-structured-q-chat-E20261206dd79c329/S002/BUILD.md
- docs/epics/present-structured-q-chat-E20261206dd79c329/S002/TESTS.md
- docs/epics/present-structured-q-chat-E20261206dd79c329/S002/evidence/SELF-REVIEW.md
- docs/epics/present-structured-q-chat-E20261206dd79c329/S002/evidence/qualification.json

## 2. HLD context

> See **HLD-dd79c32976299859** § 2. Framework summary

**Rollout phase:** Phase C — normal durable chat state
**Owns:** `sc4` (Persisted Q&A session capability and compatibility)
**Consumes:** `sc1` (Versioned Q&A request and response vocabulary), `sc2` (Revisioned request aggregate and conditional mutation port), `sc3` (Targeted widget projection and action protocol), `sc5` (Delivery intent and session queue barrier)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Pure schema/type vocabulary, deterministic validation/transitions, bounded assistant-envelope decoding and provider-neutral authoring instructions; legacy marker compatibility fixtures. No production question authoring is enabled until the full epic qualifies. Memory mutation binding establishes the consumer contract; physical durable storage and provider continuation are downstream. — owns `sc1`, `sc2`, `sc5`
- `s2`: Inline renderer, tab navigation, controls, requiredness/error/focus behavior, explicit group resolution and immutable summary; draft edit/ack reconciliation against the memory port. Its UI implementation and DOM helpers remain private. Production authoring remains gated pending durable storage and serial delivery. — owns `sc3`
- `s4`: Queue barrier, unique internal outcome continuation, reconciliation and process/delivery proofs, native-provider qualification, final authoring enablement and end-to-end compatibility. It preserves existing queue concurrency scope, tool-permission authority and workflow approval gates.

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `QaSessionStateV1`

```typescript
interface QaSessionStateV1 { readonly version: 1; readonly minimumQaReader: 1; readonly records: readonly QaRecord[] }
interface QaSessionExtension { readonly qaState?: QaSessionStateV1 | undefined }
interface QaReadCapability { readonly supportedVersion: 1; readonly safeToMutate: boolean; readonly reason?: string | undefined }
```

**Parameters:**
- `storedHead: unknown` — Untrusted parsed session head; absence is legacy, presence must be validated before a typed aggregate is exposed.

**Returns:** `QaReadCapability` — Reports supported readable/mutable state. Unsupported/corrupt/ambiguous root data remains preserved and nonactionable; never coerce it to absence.

**Errors:**
- `unsupported` when Unknown version/minimum reader/fields or unsafe aggregate.
- `storage` when Missing unreadable head, uncertain durability or ambiguous physical owner.

**Preconditions:**
- Read raw head independently of mutable get() cache.
- Validate head session and repo binding, canonical SHA256 request hashes and all historic record invariants.

**Postconditions:**
- No unknown payload is copied into QaRecord or browser JS; no implicit migration or deletion.
- Capability says storage mutation is safe; it is not provider dispatch/old-host cutover permission.

### 3.2 `QaHostStore`

```typescript
interface QaStore { read(identity: QaIdentity): Promise<QaRecord | undefined>; mutate(command: QaMutation): Promise<QaMutationResult> }
interface QaHostStore extends QaStore { commitHost(command: QaHostMutation): Promise<QaMutationResult> }
```

**Parameters:**
- `command: QaMutation | QaHostMutation` — Consume sc2 unchanged; separate host-only proof/owner operations from targeted browser draft/resolution actions.

**Returns:** `Promise<QaMutationResult>` — Canonical defensive snapshot and savedRevision only after confirmed durable commit, or a no-mutation typed refusal. Reads are fresh validated copies; same-session mismatched hash is absent, capability failures are surfaced by binding inspection, not fabricated empty state.

**Errors:**
- `invalid` when Closed shape, schema, requestHash, draft/outcome, command or phase validation fails.
- `stale` when CAS/identity/phase/terminal conflict or another historic record owns resolutionId.
- `not-owner` when Session scope/current view/trusted host owner or producer verifier fails.
- `unsupported` when Capability/aggregate version cannot be safely interpreted.
- `storage` when A failed prepublication operation is proven not to have changed canonical Q&A; safe definitive refusal.
- `QaPublicationUncertain` when Private proposed error thrown if publication may have happened, directory sync failed or outcome cannot be proved. Existing controller treats throw/deadline as uncertainty, never storage-refused.

**Preconditions:**
- One bounded async serial lane per physical session plus existing cross-host session-file lock; lock wait uses zero-wait acquire plus async retry, never a long Atomics.wait on the Q&A path.
- Under lock re-read uncached current head, capability, root ownership, request identity and expectedRevision; validate trusted ownership/view again immediately before publication.
- Production requests still cannot be admitted from stream candidates in S003; S004 supplies authentic producer proof/lease verifier and cutover readiness.

**Postconditions:**
- Draft changes exactly one question and active tab; resolution validates full group and commits immutable terminal plus ready intent in ONE head replacement.
- Same-record identical terminal retry is idempotent; conflicting payload or historic reused resolutionId is stale; no duplicate provider call or queue item exists here.
- Known failures leave canonical head unchanged. A postpublication throw retains the actual serialization tail; recovery requires locked reread plus file/directory resynchronization before any success.
- No generic whole-session save is used to emulate a conditional mutation.

### 3.3 `createFileChatSessionStore`

```typescript
declare function createFileChatSessionStore(deps: FileStoreDeps): ChatSessionStore & { hasHead(id: string): boolean };
```

**Parameters:**
- `deps: FileStoreDeps` — Existing physical root, lockRoot, write/eviction guards and Fs seam; add storage-capability access and durability operations without weakening current callers.

**Returns:** `ChatSessionStore & { hasHead(id: string): boolean }` — Existing synchronous chat API retained; proposed optional qa capability on ChatSessionStore binds a session to the dedicated asynchronous QaHostStore and inspection path. Absent capability means unsupported, never generic-save fallback.

**Errors:**
- `WriteRefusedError` when Git contract unsafe, unsupported Q&A, absent durability primitive, pinned-owner conflict, prohibited removal/promotion or forged generic Q&A update.

**Preconditions:**
- All head writers (save/append/status/migration/repair/replay/reconciliation), wrappers and eviction paths must inspect persisted Q&A before writing.
- Q&A-bearing roots require real shared lockRoot and native sync support; test fakes must explicitly opt in with real simulated durability, no silent no-op production fallback.

**Postconditions:**
- Generic save retains authoritative Q&A; a missing or lower incoming revision is ignored, conflicting/newer or new generic Q&A is refused. Only the dedicated port creates/changes it.
- Every later replacement of a Q&A-bearing head uses file-sync + rename + containing-dir-sync, including generic status/replay saves; rows affected by such saves are synchronized before head publication.
- Never evict unresolved/blocked/ready/launch-intent/running or unsupported Q&A. No whole transcript rewrite or head cache shortcut on hot Q&A mutations.

### 3.4 `createMergedChatSessionStore`

```typescript
declare function createMergedChatSessionStore(primary: ChatSessionStore, legacy: ChatSessionStore): ChatSessionStore;
```

**Parameters:**
- `primary: ChatSessionStore` — Project-local/private verified write route with the same Q&A capability.
- `legacy: ChatSessionStore` — Existing private fallback/global histories; forwarding must preserve exact physical ownership.

**Returns:** `ChatSessionStore` — Existing legacy selection retained for non-Q&A sessions; Q&A routes to one verified physical owner without caching mutation authority.

**Errors:**
- `unsupported` when Any wrapper lacks QaHostStore support or multiple divergent Q&A-bearing physical heads exist.
- `storage` when Pinned physical root becomes unwritable; preserve current state instead of automatically copying it across roots.

**Preconditions:**
- Verified-store, noteIds wrapper, merged-store and Memento binding explicitly forward or refuse the optional Q&A capability.
- Revalidate owner/root under routing/physical locking before mutations; never merge two roots by timestamp or max revision alone.

**Postconditions:**
- Q&A-bearing root stays pinned for S003; local Git exclusion loss refuses writes and shows save error. Legacy-only fallback promotion continues unchanged.
- Untracked copies, reconciliation/replay and stale caches cannot replace request/terminal/delivery state. A supported future root handoff requires a separately qualified transaction; not invented here.

## 4. Data model changes

### 4.1 `QaSessionStateV1 and persisted QaRecord aggregate` — new

Proposed sc4 definitions in vscode-plugin/src/chat/qa-session-state.ts; physical binding in vscode-plugin/src/chat/qa-session-store.ts. ChatSession owns 0..1 qaState, which owns 0..N ordered historic QaRecord values with at most one non-resolved record (preparing/pending/blocked). Each record owns exactly one immutable validated request snapshot and 1..32 questions, one draft, 0..1 terminal, 0..1 delivery. Terminal and initial ready delivery appear together. No second draft store, no head-derived record pruning, no resolution-id tombstone loss. Validate every restored persisted record against closed structures and existing sc1 validation/limits: identity matches enclosing canonical workspace/session; requestId matches request.id; requestHash is SHA256(sc1 canonical request); revision nonnegative safe integer; unique full logical identities and session-wide terminal resolutionIds; activeQuestionId known; distinct known draft answers validated individually with sc1 draft rules; aggregate draft answers <=256KiB canonical. Preparing/pending prohibit terminal/delivery; resolved requires terminal+delivery; blocked permits only explicitly supported sc2 combinations, otherwise read-only unsupported. Terminal version/requestId/hash/resolution match immutable identity, ISO timestamp is valid, response canonical<=256KiB and outcome is sc1-canonical without silent normalization. Delivery resolution matches terminal and existing sc5 fields/limits. Structural checks do not coerce/default malformed state. Duplicate/foreign/inconsistent/future records make aggregate read-only, preserve raw original. Validate all records on cold restore; cache validated unchanged history by exact head digest, never mtime alone. Hot patch validates changed question and invariants only; full answer group on resolve. Persisted head size grows with history; correctness does not rely on reading historical arrays on each keystroke. Measure representative history as well as maximum single-record payload; no truncation. A storage read error is distinct from absent legacy field.

**Call sites:**
- `src/shared/chat-qa.ts`
- `src/shared/chat-qa-state.ts`
- `vscode-plugin/src/chat/session-store.ts`
- `vscode-plugin/src/chat/session-file-store.ts`

### 4.2 `ChatSession Q&A capability and ordinary-write fence` — field-add

Add optional qaState storage field and optional structural qa capability on ChatSessionStore. Proposed capability inspection returns {capability:QaReadCapability, records:readonly QaRecord[]} only for validated supported data; private diagnostic category/verified snapshot fallback accompanies failures. The raw head remains unknown until inspected; do not type-cast unsupported payloads away. Bind per repo/session/current trusted view and host verifier; read/mutate/commitHost use sc2 signatures unchanged. Every concrete store and wrapper must preserve/pass this capability, including extension noteIds. Memento is fixture/legacy only: expose unsupported Q&A mutation unless durable commit primitives are genuinely provided; absence never counts as success. Generic save missing/lower Q&A uses locked on-disk canonical value; newer/equal conflicting/newly injected values fail without mutation. Terminal/request/identity immutability and delivery progression are never inferred from revision alone. Normal generic creates with no Q&A remain compatible. Unsupported state blocks all writes/repair/promotion/eviction of that session; safe list/history reads remain possible. Pinned Q&A owner and raw-preservation checks precede verified-store seeding and replay rewrites. Q&A cache cannot share mutable objects with generic session callers. Exclude live/undelivered/unsupported Q&A from automatic eviction; completed resolved groups follow existing explicit retention policy without inventing expiry/cancellation.

**Call sites:**
- `vscode-plugin/src/chat/session-store.ts`
- `vscode-plugin/src/chat/session-file-store.ts`
- `vscode-plugin/src/extension.ts`
- `vscode-plugin/src/chat/project-local-store.ts`

### 4.3 `QaTranscriptRef` — new

Persist role:'qa', at, identity, immutable requestSnapshot and optional terminalSnapshot exactly as sc4. Transcript row references one canonical record; 0..N projections may display its one stable admission anchor. The single anchor is appended with admission (preparing) under lock; rows are flushed/synced before the head publication, so orphan reference after pre-head interruption is inert and reconciled by identity on retry rather than duplicated. Canonical head wins on restore; reference snapshots are read-only fallback, never a writable draft or authority to create records. TerminalSnapshot is optional: do not rewrite old rows on resolution. Historical rendering overlays canonical terminal; if no canonical head or unsupported version, show only independently validated snapshots plus unavailable-state text, never actionable controls. Unknown request/schema fallback shows bounded static diagnostic, not unvalidated JSON. Admission retry checks existing anchor by full identity+hash, not transcript position. Exact immutable snapshot checks prevent mismatch; duplicate anchors render once. Transcript-window/pagination/replay, pin and registry mapping must treat role qa as a distinct row with no assistant pin/permission/selection effect; legacy rows remain byte-compatible.

**Call sites:**
- `vscode-plugin/src/chat/session-store.ts`
- `vscode-plugin/src/chat/session-file-store.ts`
- `vscode-plugin/src/chat/chat-panel.ts`
- `vscode-plugin/src/chat/render-registry.ts`

### 4.4 `Durable head transaction and uncertainty` — invariant-change

Use the same canonical-root+sessionFileName cross-host lock as ordinary file saves, retained through actual completion. Q&A operations asynchronously poll nonblocking acquisition with bounded wait; known lock contention refuses without touching files. Under lock validate scope/owner/view, capability and fresh head+canonical bytes; stage new head preserving ALL unrelated head fields and exact row count. Unique same-directory exclusive temp with restrictive existing private permissions; write all bytes, flush file, close, recheck trusted view/owner without async gap before atomic rename, then synchronize containing directory. For first root creation also sync new directory entry in parent. Existing rows/backup data required by the new head must be synchronized first. Success and cache update only after required sync. Failures before rename are definitive only when canonical bytes/digest remain unchanged; best-effort temp cleanup is not permission to rewrite canonical data. Any ambiguous rename or post-rename sync/close/read failure throws private uncertainty error; no automatic rollback or second write. Retain unknown operation and retry identity as S002 specifies. On reopening/retrying uncertain state, re-read under lock and resync exact current head and directory before success; same terminal resolution is idempotent, stale draft gets current state without blind reapplication. All generic replacements of a Q&A-bearing head inherit durability, preventing a later unsynced metadata save from erasing an earlier acknowledged draft after host loss. Platform lacking atomic replacement/file+dir synchronization is read-only unsupported; real filesystem evidence is required before any abrupt-host-loss claim. SIGKILL proves process-crash boundaries, not power-loss; protocol-order tests and qualified fsync semantics support explicitly scoped local-filesystem durability.

**Call sites:**
- `vscode-plugin/src/chat/session-file-store.ts`
- `vscode-plugin/src/chat/session-store.ts`

### 4.5 `Normal restore, binding lifecycle and compatibility` — invariant-change

Hydrate via ordinary session switch/ready/panel reload in vscode-plugin/src/chat/chat-panel.ts: increment fresh viewGeneration; dispose old controllers before any async bind; inspect supported canonical state, render historical anchors and instantiate current unresolved controller only after ownership target still matches when inspection completes. Read initial snapshots defensively from storage; reset does not mutate/cancel records. Restore preparing is nonactionable, pending restores saved answers/tab, resolved renders immutable outcome and delivery status with no provider calls, unsupported is read-only/preserved. Repeated ready/restore and load-older use stable identity anchors and never double bind. Acked data alone is guaranteed; unsent browser overlays are not falsely advertised as persisted. Reuse S002 renderer/client/protocol and icon-only/theme states; no new layout or alternate view. Rejected/Cancel reloads stay distinct; correction remains a normal user message appended separately, with queue ordering delegated to S004. No new agent authoring/admission or provider dispatch is enabled by storage readiness. Existing no-Q&A sessions retain legacy behavior. Reader marker version1/minimumQaReader1 protects cooperating S003+ readers from future formats; pre-feature binaries ignore it. Do NOT claim older-writer fencing merely from this marker: HLD requires S004 protected queue cutover, positive old-host/process quiescence and downgrade refusal before first production request. S003 tests reader0 refusal using the capability-aware seam and also records the pre-feature negative control as requiring S004. Daemon restart is storage-independent and never becomes Q&A owner.

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts`
- `vscode-plugin/src/chat/render-registry.ts`
- `vscode-plugin/src/extension.ts`
- `vscode-plugin/src/chat/session-store.ts`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc4` | implements | Own version/minimum reader, head aggregate, physical mutation binding, transcript references, capability forwarding and safe restore. |
| `sc1` | consumes | Existing validators/schema/canonical semantics and component limits unchanged; no alternate answer fields or feedback semantics. |
| `sc2` | consumes | Implement the S003 physical binding to the exact existing ports and transitions. Differential tests against S001 reference; no changes to shared wire interfaces or memory behavior. |
| `sc3` | consumes | Bind storage to existing controller/projection/action/ack; storage failure typed only for no-write proof, throws/deadlines uncertain. Preserve read-only latch, retry coalescing, intent/tab/focus and transport budgets. |
| `sc5` | consumes | Persist terminal and ready intent atomically; store subsequent supplied delivery transitions only after trusted host proof. No queue worker, process proof manufacture or provider call. |

## 7. Error paths

**Error cases**

- **Stale action or terminal conflict** (recoverable)
  - Detection: Fresh locked record revision/full identity differs, or same resolutionId has a different canonical outcome / belongs to another historic record.
  - Response: Return stale with a defensive current snapshot for the owned identity only; no data/phase change.
  - User impact: Local text stays available; explicit reload/current state; terminal cannot be overwritten.
- **Lost session/view ownership** (recoverable)
  - Detection: Trusted current target, repo/session binding, view generation or host proof fails at dequeue and immediately before publication.
  - Response: Return not-owner and let S002 latch that view read-only; no store access after latch. Already-published unknown operations remain fenced.
  - User impact: Old panels cannot edit another session; reattach provides a new owned binding.
- **Unknown or corrupt persisted aggregate** (recoverable)
  - Detection: Bounded structural parsing and sc1 semantic/hash/identity/phase checks fail, including missing reader marker, duplicate keys/records/resolution or mismatched snapshots.
  - Response: Preserve raw files without repair/promotion/eviction; capability safeToMutate=false. Display static diagnostic and only independently validated read-only snapshots. Fail closed for downstream same-session continuation.
  - User impact: History can remain inspectable; upgrade/repair requires explicit supported procedure, never drop fields.
- **Read failure mistaken for absence** (recoverable)
  - Detection: Uncached head read or rows/head consistency check throws/fails although owner head exists.
  - Response: Report storage/capability failure, not empty legacy state; never create a replacement or initialize an empty aggregate.
  - User impact: No silent loss of question history; retry after storage recovery.
- **Prepublication write/sync or lock refusal** (recoverable)
  - Detection: Existing session-file lock unavailable by deadline, write guard rejects, or temp write/file sync fails and canonical bytes are proven unchanged.
  - Response: Return definitive storage (or unsupported/not-owner as appropriate) only with proven no logical mutation; remove owned temp best effort. Preserve S002 storage-refused semantics.
  - User impact: Failed draft text retained; Reject/Cancel can proceed once this attempt is known settled.
- **Ambiguous publication or post-rename synchronization failure** (recoverable)
  - Detection: Rename may have occurred, close/dir sync fails, or a publication-stage read cannot prove exact committed bytes.
  - Response: Throw private uncertainty error; keep actual serial tail. Do not emit typed storage-refused, rollback, acknowledge, or retry changed action. Locked reread and file/dir sync required to settle.
  - User impact: UI shows save unconfirmed and fences terminal sequencing until outcome is known; identical retries coalesce.
- **Unsafe root migration or duplicate physical owners** (recoverable)
  - Detection: Verified/merged routing sees Q&A-bearing root losing Git protection or multiple divergent Q&A heads before a write/seed/cap eviction.
  - Response: Pin existing owner; refuse copying/reconciliation/eviction. Read-only diagnostic for ambiguity; ordinary non-Q&A fallback remains unchanged.
  - User impact: Saved state survives; writes may pause while root safety is restored. No automatic split-brain relocation.
- **Generic save attempts to inject or replace Q&A** (recoverable)
  - Detection: Locked canonical qaState absent but incoming supplies it, or incoming higher/equal conflicting revision, identity/request/terminal/delivery differs.
  - Response: Refuse attempted new/conflicting state; missing/lower stale incoming state uses canonical persisted state. All wrappers preserve this and retain durability on unrelated metadata saves.
  - User impact: Ordinary stale transcript/status updates cannot undo answers; malformed callers get explicit save failure.
- **Transcript anchor orphan/mismatch after interruption** (recoverable)
  - Detection: Rows have a qa reference but current head lacks matching record, or identity/hash/snapshot disagrees.
  - Response: Never admit/activate from transcript. Show validated immutable snapshot read-only/unavailable, dedupe by full identity on retry; only host proof can create canonical state.
  - User impact: No ghost actionable question or automatic submission; history remains intelligible.
- **Unsupported filesystem durability or absent storage capability** (recoverable)
  - Detection: Native file/dir sync/atomic replace cannot be provided/qualified, lockRoot absent or a wrapper lacks the Q&A port.
  - Response: Return unsupported read-only; never substitute Memento/get-save or acknowledge volatile state.
  - User impact: Feature storage not writable on unqualified configuration; legacy no-Q&A chat unaffected.
- **Unsupported old writer during rollout** (recoverable)
  - Detection: S003+ reader checks minimum reader/version; pre-feature binary ignores optional marker in negative-control fixture.
  - Response: S003 rejects unsupported versions itself. Keep production admission off; S004 must positively prove old-host/lease quiescence and protected cutover. Never claim S003 marker fences old binaries.
  - User impact: No first production request before rollout qualification; no unrelated session/process is killed.
- **Retention or replay drops active/undelivered state** (recoverable)
  - Detection: Before delete, truncate, replay repair, migration or whole-head replacement, inspect canonical QaRecord phases/delivery/capability.
  - Response: Protect preparing/pending/blocked/undelivered/unsupported sessions from eviction; replay may alter presentation rows but never canonical outcomes. No timeout/cancel from close or idle aging.
  - User impact: Question progress and immutable decisions remain; legacy retention for safe completed records remains.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Legacy session lacks qaState and all existing transcript rows use prior roles. | Byte/event-compatible legacy decode, history, writes, pins, selection and permission behavior. No empty qaState automatically inserted. |
| Optional blank draft, boolean false, alternative/comment mode, all required unanswered at Reject/Cancel. | Use existing sc1 draft/outcome semantics; restore exact acknowledged saved values, Reject/Cancel never require answer completeness. |
| All terminal kinds restored repeatedly, same resolution retried after losing acknowledgement. | One immutable terminal+ready intent, same-record identical retry idempotent without revision bump; no provider/queue side effects; fresh correction is separate ordinary row. |
| Two windows start from same revision; equal filesystem mtime/length after replacement. | One conditional write wins; loser receives current snapshot. Raw head digest and under-lock reread determine authority, not stat cache or timestamps. |
| Close/switch/reload while a mutation remains in flight or after publication but before ack. | New view generation prevents old UI posts; actual operation completes under lock. New restore reads/resynchronizes canonical state, never auto-resolves, cancels or replays. |
| Historic resolved groups plus one pending group with its anchor outside the latest transcript page. | At most one active controller from canonical head, stable deduplicated anchor/projection when paginated; historic groups remain read-only and pending cannot disappear just because its row is not in latest page. |
| Preparing or blocked restored record; terminal delivery ready/running/completed/blocked. | Preparing/blocked nonactionable, no process proofs inferred from disk. Display supported delivery state only; S004 owns reconciliation/dispatch. Explicit blocked invariants: no terminal implies no delivery; terminal requires delivery blocked; otherwise unsupported. |
| A later generic status/title/transcript save follows an acknowledged draft. | Preserve canonical Q&A and apply durability to replacement head and newly referenced rows; old acknowledgement survives later metadata writes. |
| Maximum Unicode/escaped metadata and near-limit request/draft/response coexist, followed by many historic groups. | Preserve exact sc1/sc2/sc3 limits, never apply 256KiB canonical helper to whole multi-component record/head. Validate components separately, preserve all history and measure increased head size; no silent truncation or per-key full-group validation. |

**Invariants to preserve**

- Analyzer bundle S003 durable session model/mutation/file-store discovery plus direct reads: extension owns live chat session files, daemon is not Q&A orchestration; no direct DB/cloud calls. [[c1]]
- Analyzer symbol/data-model/usage/test discovery plus S001 BUILD and S002 impact: consume pure sc1/sc2/sc5 signatures, canonical limits, terminal immutability, historic resolution uniqueness and no production authoring. [[c1]]
- Analyzer storage/restore/test bundle and S002 BUILD/self-review: retain sc3 strict target/nonce/CSP, read-only latch, pending retry coalescing and definitive versus uncertain failures; never log answer bodies. [[c1]]
- Analyzer file/merged-store tests and direct reads: retain legacy append/replay/fallback/Git-exclusion behavior for sessions without Q&A; every additional capability must survive wrapper forwarding. [[c1]]

## 8. Test strategy

**Test framework:** `Existing TypeScript node:test plus node:assert/strict, via the canonical Node22 test coordinator and installed extension host/webview TypeScript builds. Reuse S001/S002 tests and actual Chrome/CDP nonce shell fixtures; no alternate test runner, LLM or live provider needed for deterministic S003 storage qualification.`

**Test levels**

- **contract** — Freeze sc1/sc2/sc3/sc5 behavior while composing the new sc4 persisted aggregate validator and physical binding. New proposed tests in vscode-plugin/src/chat/__tests__/qa-session-state.test.ts and vscode-plugin/src/chat/__tests__/qa-session-store.test.ts.
  - Subjects: `durable Q&A transitions preserve the S001 memory contract across historical records`, `unsupported Q&A readers preserve raw state and refuse mutation repair promotion and eviction`, `fresh locked Q&A mutations reject stale views cross-session targets and terminal conflicts`
  - Fixtures: `Run same commands against S001 reference memory and freshly restored file binding: all question modes/false/empty/alternative/comment and all outcomes; compare normalized timestamp metadata only, revisions and actual semantics exactly.`, `History with reused request IDs on distinct turns, reused resolution IDs across records, max component UTF-8/Unicode/escaped metadata and exact safe-integer bounds; freeze returned snapshots to detect aliases.`, `Malformed/future/unknown-field/duplicate-key heads, unsupported reader0, invalid record phases, hash/terminal/delivery mismatches and corrupt/missing rows. No blanket cast to QaRecord.`
- **unit** — Prove lock/CAS, file publication and generic-save/retention fences with operation-order and staged-failure assertions, extending existing fake filesystem and file/merged/project-local store tests.
  - Subjects: `Q&A acknowledgement follows file replacement and directory synchronization`, `definitive and uncertain file failures preserve S002 retry and decline fences`, `generic session writes cannot inject regress or remove canonical Q&A`, `all session-store wrappers preserve pinned Q&A ownership and capability`, `Q&A transcript anchors restore and paginate as immutable deduplicated references`
  - Fixtures: `Instrument exclusive temp write -> file sync -> close -> atomic rename -> containing-dir sync -> ack; newly created directory parent sync; generic metadata and replay writes must retain durability.`, `Inject every write/sync/close/rename/dir-sync/read/cleanup failure. Prepublication failure only typed if canonical unchanged; postpublication failure throws uncertainty. Missing sync/lock support refuses.`, `Two independent store instances, equal mtime/equal byte-size revisions, lock contention/ownership loss before publication, stale cached mutable ChatSession, delayed jobs crossing both retry clocks.`, `Exercise optional qa port forwarding through file, Memento refusal, noteIds, verified/merged fallback and legacy routes. Unsafe root pinning and divergent-copy ambiguity refuse all promotion/eviction writes; legacy no-Q&A behavior unchanged.`
- **integration** — Real temporary local filesystem and real child-process restart/crash validation in proposed vscode-plugin/src/chat/__tests__/qa-session-store.integration.test.ts, plus existing session file-store integration tests.
  - Subjects: `interrupted Q&A publication restores one canonical revision without false acknowledgement`, `normal Q&A restore preserves acknowledged drafts and active tabs without recovery or submission`, `restored terminal outcomes and delivery intents stay immutable and idempotent`, `fresh locked Q&A mutations reject stale views cross-session targets and terminal conflicts`, `Q&A acknowledgement follows file replacement and directory synchronization`
  - Fixtures: `Parent owns child processes and lock files; test-only pause hook for before/after temp/file sync, rows sync, rename and dir sync, and after durable commit before ack. SIGKILL, await exit, then fresh process reopens.`, `Assert no success before barrier, previous-or-new complete head per boundary, request/terminal+ready intent inseparable, idempotent terminal retry, no pending revival, history/resolution uniqueness and lock reclaim after proven child death.`, `Fault matrix includes admission anchor rows-first orphan, whole-head status replacement following an ack and interrupted backup/replay; do not claim SIGKILL simulates physical power loss.`, `Record native filesystem/platform and synchronization support. Explicitly unsupported platform cannot silently skip required local qualification or count as pass.`
- **integration** — Run real existing chat shell/controller with FILE binding, not memory substitution, in proposed vscode-plugin/src/chat/__tests__/qa-session-restore.test.ts and the current browser fixtures.
  - Subjects: `normal Q&A restore preserves acknowledged drafts and active tabs without recovery or submission`, `restored terminal outcomes and delivery intents stay immutable and idempotent`, `follow-up corrections append ordinary user messages without changing the original Q&A`, `Q&A transcript anchors restore and paginate as immutable deduplicated references`, `definitive and uncertain file failures preserve S002 retry and decline fences`, `S003 storage readiness leaves authoring delivery permissions and queue cutover disabled`
  - Fixtures: `Normal chat switch/reopen, repeated ready/panel reload, fresh host construction and daemon-disconnect/reconnect simulation restore exact saved answers/tab across two sessions, preserving fresh generation and old-target refusal.`, `Every terminal kind remains read-only; historic anchor outside latest page, duplicate/mismatched/orphan refs, unknown head fallback and legacy pins/permission/selection/markdown retained.`, `Delayed real file writes crossing 2.3seconds, known refusal then Reject/Cancel, unknown publication then retry, frozen tab/focus and local text retention. Assert actual write counts, no false saved state, no provider/permission effects.`, `Follow-up correction goes through existing normal message/queue path as a new user row; original terminal unchanged. Existing queue serialization regression remains; S004-specific Q&A barrier and native delivery are explicitly not claimed.`
- **smoke** — Reference-machine durability and interaction timing against actual file binding, plus canonical builds/import boundaries and exact-source qualification. Proposed vscode-plugin/src/chat/__tests__/qa-session-performance.test.ts and S003/evidence/qualify-s003.mjs.
  - Subjects: `durable Q&A input tab and save acknowledgement satisfy recorded reference budgets`, `S003 acceptance qualification binds exact sources upstream approvals and retained test evidence`, `S003 storage readiness leaves authoring delivery permissions and queue cutover disabled`
  - Fixtures: `Warmup10edits/2tabs then >=100trusted input edits,40tab transitions, host ack samples, recording raw data/machine/OS/filesystem/Chrome/VSCode/Node22 versions. UI p95<=100ms, tab<=150ms, durable ack<=500ms uncontended local disk; delayed storage displayed as Saving independently.`, `32questions/32options and256KiB components at limit, mixed widgets, and representative history >=100resolved groups plus current pending. Full head rewrite cost and cache invalidation included; report exact head bytes and no unexplained exclusions.`, `Canonical backend build, extension host/webview typechecks+bundle, browser import boundary/CSP, all S001/S002 required affected tests and new S003 tests; source manifest frozen before/after, upstream approval hashes/log hashes/child cleanup verified.`, `Retain raw per-file titles/results and assert declared cases actually ran, zero missing/skipped/failure/cancellation. Preserve disclosed chat-panel-only legacy forced-exit limit; no repo-wide all-tests, installed-VSCodeGUI or physical-power-loss claim.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `normal Q&A restore preserves acknowledged drafts and active tabs without recovery or submission`, `interrupted Q&A publication restores one canonical revision without false acknowledgement`, `Q&A acknowledgement follows file replacement and directory synchronization`, `Q&A transcript anchors restore and paginate as immutable deduplicated references`, `durable Q&A input tab and save acknowledgement satisfy recorded reference budgets` |
| `ac2` | `restored terminal outcomes and delivery intents stay immutable and idempotent`, `durable Q&A transitions preserve the S001 memory contract across historical records`, `generic session writes cannot inject regress or remove canonical Q&A`, `interrupted Q&A publication restores one canonical revision without false acknowledgement`, `S003 storage readiness leaves authoring delivery permissions and queue cutover disabled` |
| `ac3` | `follow-up corrections append ordinary user messages without changing the original Q&A`, `restored terminal outcomes and delivery intents stay immutable and idempotent`, `S003 storage readiness leaves authoring delivery permissions and queue cutover disabled` |
| `ac4` | `fresh locked Q&A mutations reject stale views cross-session targets and terminal conflicts`, `all session-store wrappers preserve pinned Q&A ownership and capability`, `generic session writes cannot inject regress or remove canonical Q&A`, `definitive and uncertain file failures preserve S002 retry and decline fences`, `unsupported Q&A readers preserve raw state and refuse mutation repair promotion and eviction` |

## 9. Migration

**State before:** Analyzer bundle S003 durable session model/mutation/file-store discovery (c1), checked against current sources: extension-local synchronous ChatSessionStore persists head+NDJSON via temp/rename under root/session file locks, with verified local/private fallback and merged legacy histories. S001 supplies pure schema/memory ports and inert decoder; S002 supplies opt-in memory-bound widget, with final source25ffa07bc/967tests. No qaState, durable Q&A mutation port or role qa exists in production; file/dir sync is absent from current Fs seam.

**State after:** An additive sc4 capability persists supported Q&A in the existing session head, uses dedicated conditional durable operations, preserves canonical Q&A through generic save/replay/retention and restores references/drafts/terminal summaries through normal chat. Existing legacy records require no backfill. Production authoring/stream admission and provider delivery remain disabled until S004 has qualified protected old-writer/queue cutover.

**Zero downtime:** no — **Data rewrite:** no

**Steps**

1. Introduce sc4 storage definitions, strict supported/unknown inspection and explicit optional port forwarding/refusal on every store/wrapper. Keep legacy no-Q&A session bytes and behavior unchanged; ship capability-aware readers before any production data is written. — ↩ rollbackable _(needs: `Production Q&A authoring disabled.`)_
2. Add native durable head publication and conditional binding, generic-write preservation, root pinning and retention fences. Reuse existing shared-root lock identity, require lock/sync support. No production Q&A creation or automatic conversion of legacy selection/permission rows. — ↩ rollbackable _(needs: `No Q&A-bearing production sessions.`)_
3. Bind normal restoration to supported persisted records, register role qa presentation anchors, reuse S002 native widget states and verify repeated ready/pagination/view disposal. Restore does not call provider or grant permissions. Memory fixture remains test-only; lack of durable capability refuses rather than falling back. — ↩ rollbackable _(needs: `Storage capability passed, production authoring still disabled.`)_
4. Qualify complete storage/browser/crash/performance and S001/S002 compatibility suites on frozen sources; publish exact upstream bindings and operational limits. Synthetic qualification data stays in owned test roots, not user sessions. — ↩ rollbackable _(needs: `All required cases ran; native filesystem synchronization support recorded.`)_
5. Hand off sc4 readiness to S004. First production Q&A needs S004's protected queue schema/capability cutover, positively quiescent old hosts/leases/processes and native delivery qualification. An optional marker alone is explicitly insufficient; do not enable or kill unrelated sessions here. After first durable Q&A, downgrade only through an explicit supported export/rollback path once no live Q&A/delivery remains; never strip qaState or demote outcomes to legacy rows. — ✕ non-rollbackable _(needs: `S004 approved cutover and final enablement, outside S003.`)_

**Backward compat:** Additive optional head field and role qa; legacy sessions remain readable/writable with no migration/backfill. Cooperating readers with lower supportedVersion must refuse Q&A-bearing mutation and preserve raw state. Truly pre-feature binaries cannot be forced to honor a new field: S004 must fence them using quiescence/protected queue version cutover before production admission. Unknown/future state blocks repair/save/promotion/eviction and downstream unsafe continuation. Root owner stays pinned for Q&A; Git contract loss pauses mutation rather than silently relocating history. No public IPC changes, direct REST or deprecated insrc-ide work.

## 10. Alternatives considered

### 10.1 a1: Conditional Q&A port on the existing session-head store — **CHOSEN**

Persist sc4 in the existing head, add a dedicated lock-bound port, and keep ordinary saves from authoring Q&A.

Smallest complete shape: additive qaState and read capability, with storage-owned conditional QaHostStore binding and immutable transcript references. Physical file binding re-reads under the existing root/session lock, commits only the head for drafts/resolutions, fsyncs the replacement and directory before acknowledgement. All wrappers route the capability without generic get/save emulation. Normal generic saves preserve authoritative on-disk Q&A and reject unsupported/conflicting state. Existing head/rows and root-fallback behavior are reused; Q&A-bearing physical roots are pinned and unsafe promotion is refused rather than split-brain copied. S004 supplies pre-feature writer quiescence and final cutover.

### 10.2 a2: Asynchronous session command facade with Q&A-specialized head transactions

Place all Q&A and ordinary head updates behind a new session command facade while retaining the same on-disk aggregate.

Keep sc4 in the existing head and QaHostStore unchanged, but introduce a single asynchronous command facade for session save/status/replay/Q&A operations. The facade owns lock waits, uncached reads, head/rows durability, conditional transitions and restoration. Existing synchronous callers would delegate through asynchronous adapters or be migrated; no queue/provider capability is added. Analyzer confirms synchronous ChatSessionStore and multiple wrappers are already entrenched, so this replaces more boundary plumbing than a1.

**Rejected because:** Can satisfy the same criteria/contracts but requires a larger asynchronous conversion of unrelated synchronous chat saves and replay paths, increasing risk without user-visible S003 benefit.

## 11. References

- **[[c1]]** `analyze-bundle` `s1.analyzeBundles[0]` — "insrc_analyze_step run completed with symbol.locate, data-model.trace, usage.example, physical string lookup and two test.locate probes. It located sc1/sc2/sc5 in src/shared/chat-qa.ts and the memory "
- **[[c2]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/HLD.md`
- **[[c3]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S001/BUILD.md`
- **[[c4]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S002/BUILD.md`
- **[[c5]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S002/evidence/SELF-REVIEW.md`
- **[[c6]]** `code` `vscode-plugin/src/chat/session-file-store.ts`
- **[[c7]]** `code` `vscode-plugin/src/chat/session-store.ts`
- **[[c8]]** `code` `vscode-plugin/src/chat/chat-panel.ts`
- **[[c9]]** `code` `vscode-plugin/src/extension.ts`
- **[[c10]]** `step-output` `s4`
- **[[c11]]** `step-output` `s5`
- **[[c12]]** `step-output` `s6`
- **[[c13]]** `step-output` `s7`
- **[[c14]]** `step-output` `s3`

## Citations

- **[[c1]]** `analyze-bundle` `s1.analyzeBundles[0]` — "insrc_analyze_step run completed with symbol.locate, data-model.trace, usage.example, physical string lookup and two test.locate probes. It located sc1/sc2/sc5 in src/shared/chat-qa.ts and the memory "
- **[[c2]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/HLD.md`
- **[[c3]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S001/BUILD.md`
- **[[c4]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S002/BUILD.md`
- **[[c5]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S002/evidence/SELF-REVIEW.md`
- **[[c6]]** `code` `vscode-plugin/src/chat/session-file-store.ts`
- **[[c7]]** `code` `vscode-plugin/src/chat/session-store.ts`
- **[[c8]]** `code` `vscode-plugin/src/chat/chat-panel.ts`
- **[[c9]]** `code` `vscode-plugin/src/extension.ts`
- **[[c10]]** `step-output` `s4`
- **[[c11]]** `step-output` `s5`
- **[[c12]]** `step-output` `s6`
- **[[c13]]** `step-output` `s7`
- **[[c14]]** `step-output` `s3`
