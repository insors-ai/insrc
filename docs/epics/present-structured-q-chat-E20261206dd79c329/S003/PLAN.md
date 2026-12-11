<!-- insrc:artifact PLAN-dd79c32976299859-s3 -->

# Plan: STORY-dd79c32976299859-s3

## Summary

**Epic:** `present-structured-q-chat`
**LLD run:** `wf-1796647819127-tv6bgs`
**LLD effective hash:** `9521208c7dee...`

Build durable Q&A storage and normal restoration around the existing session head and approved mutation/UI contracts. Establish validation and synchronized file publication before connecting conditional writes, stale-writer fences, ownership routing and history restoration. Qualify real disk failures, process recovery, browser behavior and latency, then produce a source-bound BUILD handoff without enabling S004 provider delivery.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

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

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Define persisted Q&A state and reader capability | M | — | — | unit: persisted Q&A validation preserves exact shared semantics and component bounds; unit: legacy absent and unsupported corrupt future Q&A states remain distinct and immutable | [[c1]] [[c2]] |
| 2 | **`t2`** Add durable head publication and uncertainty primitives | M | — | `t1` | unit: Q&A acknowledgement follows durable publication and directory synchronization; unit: publication-stage failures distinguish definite refusal from uncertainty; integration: native session publication requires real synchronization and existing lock identity | [[c3]] [[c4]] |
| 3 | **`t3`** Protect Q&A through ordinary saves replay and retention | M | — | `t1`, `t2` | unit: generic stale and forged session saves cannot replace canonical Q&A; unit: Q&A retention repair replay and metadata writes preserve state and durability | [[c2]] [[c3]] [[c4]] |
| 4 | **`t4`** Implement conditional durable drafts and terminal decisions | M | — | `t1`, `t2`, `t3` | unit: durable Q&A transitions match S001 memory behavior across historical decisions; integration: file-backed drafts and terminal mutations enforce current ownership revision and immutable outcomes | [[c1]] [[c3]] [[c4]] |
| 5 | **`t5`** Persist host mutations and immutable transcript admission anchors | M | — | `t1`, `t2`, `t3`, `t4` | unit: host-only durable Q&A mutations require trusted proofs and preserve delivery transitions; integration: admission anchors are durable idempotent and inert before canonical head publication | [[c1]] [[c2]] [[c3]] [[c4]] |
| 6 | **`t6`** Forward capabilities and pin physical session ownership | M | — | `t1`, `t2`, `t3`, `t4`, `t5` | unit: all session wrappers forward or refuse Q&A capability without generic-save fallback; integration: Q&A physical ownership remains pinned across unsafe roots stale copies and merged histories | [[c2]] [[c3]] [[c4]] [[c8]] |
| 7 | **`t7`** Render Q&A history references through normal transcript views | M | — | `t1`, `t5`, `t6` | unit: Q&A transcript references paginate and deduplicate without affecting legacy roles; integration: canonical terminal history and unsupported reference fallback remain nonactionable | [[c2]] [[c5]] [[c6]] |
| 8 | **`t8`** Bind durable Q&A to ordinary chat restoration | M | — | `t4`, `t5`, `t6`, `t7` | integration: normal chat restoration binds saved Q&A drafts under a fresh owned view; integration: restored outcomes stay fixed and follow-up corrections enter the ordinary message path; integration: storage-only integration cannot enable authoring provider delivery or permissions | [[c3]] [[c5]] [[c6]] [[c8]] |
| 9 | **`t9`** Qualify real file failures cross-window races and process recovery | M | — | `t2`, `t3`, `t4`, `t5`, `t6`, `t7`, `t8` | integration: native crash boundaries preserve a complete Q&A revision and inseparable terminal intent; integration: independent file writers reject stale views and recover after proven owner exit; integration: postpublication uncertainty cannot acknowledge or silently reapply a changed mutation | [[c3]] [[c4]] [[c7]] |
| 10 | **`t10`** Qualify disk-backed browser restoration and retry behavior | M | — | `t7`, `t8`, `t9` | integration: native file-backed widgets restore answers tabs and immutable outcomes across session lifecycle; integration: delayed real file operations preserve retry decline read-only and navigation fences | [[c5]] [[c6]] [[c7]] |
| 11 | **`t11`** Qualify durable save and interaction latency | M | — | `t8`, `t9`, `t10` | integration: native durable Q&A input tab and acknowledgement meet reference performance budgets | [[c5]] [[c6]] [[c7]] |
| 12 | **`t12`** Run complete S003 qualification self-review and BUILD handoff | M | — | `t1`, `t2`, `t3`, `t4`, `t5`, `t6`, `t7`, `t8`, `t9`, `t10`, `t11` | smoke: S003 canonical backend extension builds and browser import boundaries pass; smoke: S003 all required current and affected predecessor cases pass without missing or skipped coverage; smoke: S003 qualification and critical self-review bind exact sources approved artifacts and retained evidence | [[c1]] [[c2]] [[c3]] [[c4]] [[c5]] [[c6]] [[c7]] [[c8]] |

### 2.1 TASK-dd79c32976299859-s3-t1 — Define persisted Q&A state and reader capability

Add proposed qa-session-state.ts sc4 types/validation and capability inspection, composing existing sc1 schemas/limits and consuming sc2/sc5. Separate absent legacy data, supported records and unknown/corrupt data; no production enablement.

**Acceptance checks:**
- Validates scoped identities/hashes, component byte/Unicode limits, revision/phase/draft/terminal/delivery combinations, unique records/resolution ids and at most one unresolved group without coercion.
- Unsupported/corrupt/future payload remains preserved, read-only and distinct from missing state; immutable supported snapshots are defensive copies.
- No shared sc1/sc2/sc3/sc5 wire/answer semantics changed; no generic whole-head256KiB limit or historical truncation introduced.

### 2.2 TASK-dd79c32976299859-s3-t2 — Add durable head publication and uncertainty primitives

Extend session-file-store Fs/lock seams with scoped durable publication and explicit error stages, asynchronous zero-wait lock polling for Q&A, source-preserving recovery and qualified native file/directory sync.

**Acceptance checks:**
- Under existing canonical root/session lock stage exclusive same-directory temp, sync referenced rows/new directory entries as needed, sync file then atomic replacement then directory; success follows final barrier.
- Prepublication typed storage refusal proves canonical unchanged; ambiguous rename/postpublication sync failures throw uncertainty and do not roll back or release an active operation early.
- Absent native sync/lock support refuses Q&A mutation rather than volatile fallback; exact current-head resynchronization settles uncertainty before later success.

### 2.3 TASK-dd79c32976299859-s3-t3 — Protect Q&A through ordinary saves replay and retention

Guard every generic session write/repair/eviction/migration path and preserve authoritative Q&A from the freshly locked head; make later metadata writes preserve previously acknowledged durability.

**Acceptance checks:**
- Missing/lower stale incoming Q&A preserves canonical; newly injected/higher/equal conflicting values refuse. Revision alone cannot replace request/terminal/delivery.
- All generic replacements of Q&A-bearing heads synchronize required rows/head/directory; stale mutable cache objects cannot bypass authority.
- Unsupported Q&A refuses mutation/repair/promotion/eviction; preparing/pending/blocked and undelivered outcomes are not auto-evicted; no-Q&A append/replay/retention behavior stays compatible.

### 2.4 TASK-dd79c32976299859-s3-t4 — Implement conditional durable drafts and terminal decisions

Bind QaStore read/mutate to uncached locked sc4 state in proposed qa-session-store.ts, preserving existing S001 transitions and S002 refusal/retry behavior.

**Acceptance checks:**
- Fresh scope/view/ownership checks occur at dequeue and immediately before publication; full identity+expectedRevision CAS prevents cross-session/stale writes.
- Draft validates changed question/active tab; full-group resolution stores immutable response and ready intent atomically, with historical resolution uniqueness and idempotent same-record retry.
- Read returns current defensive supported snapshot; no generic get/save emulation; committed success/ack only after durability; actual pending operation remains serialized past notification deadlines.

### 2.5 TASK-dd79c32976299859-s3-t5 — Persist host mutations and immutable transcript admission anchors

Implement existing admit/activate/delivery-transition port with trusted injected verifier, plus sc4 QaTranscriptRef type and one rows-first durable admission anchor. Add safe inert handling for new row variant wherever required to keep builds coherent.

**Acceptance checks:**
- Consume exact sc2 proof/ownership/lifecycle rules; host-only mutations are unreachable from browser/model actions and never launch a provider.
- Admission writes/syncs immutable reference before head; interrupted orphan is inert and retries reconcile stable identity without duplicate anchors. Preparing cannot become actionable without authentic terminal+exit verification.
- Delivery transitions preserve response/resolution immutability and expectedRevision/owner token checks; no producer proof is fabricated from restored decoder data. Production admission remains disabled.

### 2.6 TASK-dd79c32976299859-s3-t6 — Forward capabilities and pin physical session ownership

Wire optional Q&A capability through concrete file/Memento-refusal, verified and merged stores and extension noteIds; preserve root ownership and fail safely on unsafe local root or conflicting copies.

**Acceptance checks:**
- Every wrapper explicitly forwards/refuses the port, with no fallback to generic save or Memento acknowledgement.
- A Q&A-bearing physical owner remains pinned across local/private/global routing; Git-contract loss pauses writes and duplicate divergent heads become read-only, never timestamp/max-revision merged.
- Preflight fences precede seeding/reconciliation/eviction; stale caches or replay cannot silently promote/drop state. Existing legacy-only fallback/promotion tests continue to pass.

### 2.7 TASK-dd79c32976299859-s3-t7 — Render Q&A history references through normal transcript views

Integrate canonical read-only outcomes/safe snapshot fallback into existing registry, transcript pagination/windowing and pin behavior, reusing S002 renderer/protocol rather than another UX.

**Acceptance checks:**
- Exactly one presentation anchor by full identity/hash; canonical head overlays terminal state and no editable draft is duplicated in transcript.
- Unknown/missing/mismatched/orphan references are independently validated and inert; no unsupported JSON becomes executable markup or actionable record.
- Pagination and latest-window restore preserve historic summaries and pending visibility; role qa never becomes an assistant pin, selection, permission or grant. Legacy rows and icon-only themed UX remain compatible.

### 2.8 TASK-dd79c32976299859-s3-t8 — Bind durable Q&A to ordinary chat restoration

Replace production restore's lack of durable binding for supported saved state with the sc4 binding, fresh generation/target ownership and existing S002 controllers; retain memory injection only for tests.

**Acceptance checks:**
- Switch/reopen/ready/panel reload/fresh host and daemon restart restore acknowledged saved drafts/tab automatically, without cancellation or auto-submission; preparing/blocked/unknown/terminal stay nonactionable.
- Dispose prior controller before async bind and recheck session/generation on completion; pending anchors outside latest page still surface once and old projections/actions cannot revive writes.
- Retain S002 read-only latch, retry coalescing, definitive/uncertain fences, dirty overlays and frozen navigation. Normal correction remains a separate user message, original terminal immutable; S004 queue/barrier/provider cutover not implemented.

### 2.9 TASK-dd79c32976299859-s3-t9 — Qualify real file failures cross-window races and process recovery

Add native filesystem/owned-child tests with publication pause points, failures at all I/O boundaries, independent writers and fresh-process restore; retain diagnostic evidence without answer text.

**Acceptance checks:**
- Crash matrix covers rows/temp/file-sync/rename/dir-sync/commit-before-ack and later generic metadata rewrite; cold restore sees complete old/new revision and terminal+ready intent inseparable.
- Two actual store instances and stale views prove CAS, current-state return, idempotent terminal retry and historical resolution uniqueness; equal stats do not substitute for exact head digest.
- All children/locks/profiles owned and awaited; unknown publication cannot produce storage-refused or duplicate writes. Platform/file-system sync scope recorded; SIGKILL is not labeled physical power loss.

### 2.10 TASK-dd79c32976299859-s3-t10 — Qualify disk-backed browser restoration and retry behavior

Drive actual nonce shell and real file binding for supported/read-only restore, all immutable outcomes, separate corrections, stale views and delayed/refused publication; no memory-store substitution.

**Acceptance checks:**
- Actual browser tests exercise supported and read-only restore, repeated ready/pagination, all terminal kinds and separate correction row with no provider/permission side effects.
- 2.3second writes crossing both retry clocks preserve local text, exact write counts, Reject/Cancel fences, read-only latches and tab/focus.

### 2.11 TASK-dd79c32976299859-s3-t11 — Qualify durable save and interaction latency

Measure reference browser and actual local-disk acknowledgement performance at maximum single-record components and representative historical head size, independently of behavior qualification.

**Acceptance checks:**
- After10edit/2tab warmup, >=100trusted edits and40tabs with raw file-ack samples meet p95 input<=100ms/tab<=150ms/durable ack<=500ms on recorded local filesystem, including32questions/32options/256KiB components and>=100historic groups. No memory timing substitution.
- Retain raw samples, exact head bytes, hardware/OS/filesystem/Chrome/VSCode/Node versions and source hashes. Uncontended healthy storage and delayed fault samples are reported separately; no silent exclusions, percentile substitution or weakened budgets.

### 2.12 TASK-dd79c32976299859-s3-t12 — Run complete S003 qualification self-review and BUILD handoff

Bind approved upstreams and exact sources, run canonical backend/extension builds and full affected S001/S002/S003 suites, critically review all tasks/cross-story contracts and persist final BUILD/TESTS evidence.

**Acceptance checks:**
- Every S003 ac1–ac4 maps to substantive passing named cases; all required prior affected and new tests ran with zero missing/skipped/failure/cancellation, retained logs/source hashes and owned cleanup.
- Canonical build, extension host/webview typechecks/bundle, CSP/import boundaries and current sequence/source consistency pass on frozen sources; LLD/HLD/PLAN approvals/revisions/hashes bound exactly.
- BUILD starts Epic impact: and names s1/s2; record all fixes, disk/performance/crash evidence and limits including legacy chat-panel-only forced exit, no installed VSCodeGUI/physical-power-loss/provider qualification. No production authoring/queue cutover enabled.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| durable Q&A transitions preserve the S001 memory contract across historical records | `t1`, `t4`, `t5`, `t9` |
| unsupported Q&A readers preserve raw state and refuse mutation repair promotion and eviction | `t1`, `t3`, `t6`, `t7` |
| fresh locked Q&A mutations reject stale views cross-session targets and terminal conflicts | `t4`, `t5`, `t6`, `t8`, `t9` |
| Q&A acknowledgement follows file replacement and directory synchronization | `t2`, `t3`, `t4`, `t9` |
| definitive and uncertain file failures preserve S002 retry and decline fences | `t2`, `t4`, `t8`, `t9`, `t10` |
| generic session writes cannot inject regress or remove canonical Q&A | `t3`, `t6`, `t9` |
| all session-store wrappers preserve pinned Q&A ownership and capability | `t6`, `t9` |
| Q&A transcript anchors restore and paginate as immutable deduplicated references | `t5`, `t7`, `t8`, `t10` |
| interrupted Q&A publication restores one canonical revision without false acknowledgement | `t2`, `t5`, `t9` |
| normal Q&A restore preserves acknowledged drafts and active tabs without recovery or submission | `t7`, `t8`, `t9`, `t10` |
| restored terminal outcomes and delivery intents stay immutable and idempotent | `t4`, `t5`, `t7`, `t8`, `t9`, `t10` |
| follow-up corrections append ordinary user messages without changing the original Q&A | `t8`, `t10` |
| S003 storage readiness leaves authoring delivery permissions and queue cutover disabled | `t5`, `t6`, `t8`, `t10`, `t12` |
| durable Q&A input tab and save acknowledgement satisfy recorded reference budgets | `t11`, `t12` |
| S003 acceptance qualification binds exact sources upstream approvals and retained test evidence | `t12` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/LLD.md#3-contract-details` — "§3.1 QaSessionStateV1 / reader capability; §4.1 persisted aggregate validation; consume shared schemas and transition semantics."
- **[[c2]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/LLD.md#4-data-model-changes` — "§4.2 ordinary-write/retention/capability fence; §4.3 immutable transcript references and host admission anchor."
- **[[c3]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/LLD.md#3-contract-details` — "§3.2 QaHostStore conditional physical binding; §3.3 file store durability; §4.4 publication and uncertainty."
- **[[c4]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/LLD.md#7-error-paths` — "Errors, stale/ownership conflicts, known refusal versus uncertain publication, unsafe routing, unsupported state, durability and migration preservation."
- **[[c5]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/LLD.md#4-data-model-changes` — "§4.5 normal restore and binding lifecycle: fresh generation, current record, immutable terminal and separate corrections."
- **[[c6]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/LLD.md#6-interaction-with-shared-contracts` — "Only sc4 owned by S003; sc1/sc2/sc3/sc5 consumed unchanged. S001/S002 impact and S004 provider/queue/cutover boundaries retained."
- **[[c7]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/LLD.md#8-test-strategy` — "All ac1–ac4 mappings; native storage/crash/multiwindow, actual file-backed browser and exact-source/reference timing qualification."
- **[[c8]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/LLD.md#3-contract-details` — "§3.4 merged/verified/session capability forwarding and pinned physical owner; §9 additive rollout without authoring cutover."
