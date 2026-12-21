<!-- insrc:artifact LLD-04c4bdff636fc8b9-s1 -->

# LLD: STORY-04c4bdff636fc8b9-s1 — Activate qualified structured Q&A in the VS Code host

## Summary

**Epic:** `activate-qualified-structured-q-vs-code`
**HLD base run:** `wf-1797752419075-6qslg4`
**HLD effective hash:** `61a8333e730f...`

Activate structured questions in existing chats through a preservation-first migration and a qualified host release. Keep verified backups of chats, drafts, queued messages, attachments and decisions, and import them into a newly registered storage generation. Unfinished or uncertain work stays paused with explicit recovery; migration never resends it or inherits past tool approvals. Install and activate only after final-source native/browser/crash qualification and human BUILD approval.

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
10. [UX](#10-ux)
11. [References](#11-references)

## 1. Epic impact analysis

**Does not apply**: Standalone rollout story; completed parent capability is a consumed baseline, not an unfinished sibling of this story.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `createQueueFactory`

```typescript
createQueueFactory(deps: QueueFactoryDeps): ((runner: QueuedTurnRunner) => ChatQueueWorker) | undefined
```

**Parameters:**
- `deps: QueueFactoryDeps` — Existing factory deps extended with a native-selected chat generation and migration port; release policy and admission are captured by the host.

**Returns:** `((runner: QueuedTurnRunner) => ChatQueueWorker) | undefined` — Existing factory shape; private migration guards cover all claim/spawn paths.

**Errors:**
- `QueueOpenFailure` when Queue/generation storage cannot be opened safely; returns undefined with a classified notice. Invalid authoring policy alone disables authoring, not ordinary chat.

**Preconditions:**
- Active generation selected from a verified native publication receipt, not workspace/model input.
- No missing/corrupt pointer fallback to the retired source queue.

**Postconditions:**
- Composer/recovery stay usable on capability refusal.
- Imported hold is checked in the same protected transactions as FIFO, capacity and ownership; legacy lease tokens never become current.

### 3.2 `createQaAuthoringReadiness`

```typescript
createQaAuthoringReadiness(store: SessionQueueStore, capability: QaSessionCapability, policy?: QaAuthoringPolicy): QaAuthoringReadiness
```

**Parameters:**
- `store: SessionQueueStore` — Current native generation queue.
- `capability: QaSessionCapability` — Current physically verified destination capability.
- `policy: QaAuthoringPolicy` _(optional)_ — Host release catalog and current installed tuple; proposed named return type describes existing returned readiness port.

**Returns:** `QaAuthoringReadiness` — Existing enabled/current/ready semantics; proposed type alias only.

**Errors:**
- `false` when Readiness returns false for missing/stale qualification, current ownership, source/runtime tuple or writable capability; caught failures do not escape into the UI.

**Preconditions:**
- Trusted installed release payload matches catalog and current approved rollout BUILD.
- Exact provider/model/effort/permission/runtime tuple actually qualified; source changes need fresh evidence.

**Postconditions:**
- No browser/model/chat setting supplies approval or activation.
- Before reservation, unsupported selections run ordinary chat without Q&A authoring; after a producer reservation any freshness loss uses existing retained recovery and never silently reruns ordinary.

### 3.3 `createQaStorageRegistration`

```typescript
createQaStorageRegistration(input: QaStorageRegistrationInput): QaStorageRegistration
```

**Parameters:**
- `input: QaStorageRegistrationInput` — Existing native workspace/globalStorage capture, extended with an optional verified active-generation descriptor; not a root array/completeness claim.

**Returns:** `QaStorageRegistration` — Native registration for actual new-generation roots; default existing behavior unchanged.

**Errors:**
- `Error` when Native scope, data, ownership or operation verification fails; preserve source/stage and surface the concrete existing error/refusal without treating uncertain publication as absence.

**Preconditions:**
- Generation descriptor minted from genuine new queue creation and verified native paths.
- Legacy sources are read-only import provenance, not writable generation roots.

**Postconditions:**
- A new queue receives a real native birth at creation; no birth is written to the untracked source.
- All new profile writers append their native footprint before use; old registration formats remain supported in their original scope.

### 3.4 `createQaColdStartAuthority`

```typescript
createQaColdStartAuthority(input: QaColdStartScope): QaCutoverAuthority
```

**Parameters:**
- `input: QaColdStartScope` — Existing authority for a supported registered queue; the new generation is its target.

**Returns:** `QaCutoverAuthority` — Existing actual census authority; migration preparation has a separate native ownership receipt.

**Errors:**
- `Error` when Native scope, data, ownership or operation verification fails; preserve source/stage and surface the concrete existing error/refusal without treating uncertain publication as absence.

**Preconditions:**
- Controlled offline operator window; active/unknown supported writers refuse execution.
- Do not call it on the untracked source with fabricated coverage.

**Postconditions:**
- No process is killed, no global MCP/config is changed.
- Native maintenance ownership and source-retirement checks are independently verified; unknown old lifetime remains unknown.

### 3.5 `prepareQaQueueCutover`

```typescript
prepareQaQueueCutover(db: SqliteDatabase, path: string, options: QaQueueCutover, observe?: (pid: number) => ProcessObservation): QaPreparedCutover
```

**Parameters:**
- `db: SqliteDatabase` — New-generation schema3 DB created with genuine native registration.
- `path: string` — Canonical destination queue path.
- `options: QaQueueCutover` — Existing native authority.
- `observe: (pid: number) => ProcessObservation` _(optional)_ — Existing native observation seam.

**Returns:** `QaPreparedCutover` — Existing backup/apply/finish/release boundary.

**Errors:**
- `QaQueueCutoverRefused | Error` when Native scope, data, ownership or operation verification fails; preserve source/stage and surface the concrete existing error/refusal without treating uncertain publication as absence.

**Preconditions:**
- Only a genuinely registered destination or already supported existing queue is eligible.
- The untracked source remains schema3; its retirement marker/fences are a distinct proposed protocol, never a fake schema4 conversion.

**Postconditions:**
- Reuse existing WAL/FULL backup/fence verification unchanged.
- Do not weaken readQaStorageCoverage or invent a historical lifetime proof.

### 3.6 `createChatQueueStore`

```typescript
createChatQueueStore(deps: SessionQueueStoreDeps): SessionQueueStore
```

**Parameters:**
- `deps: SessionQueueStoreDeps` — Existing queue constructor; optional proposed native migration port checks generation/import holds.

**Returns:** `SessionQueueStore` — Existing queue operations plus a private migration port.

**Errors:**
- `StoreUnavailable | StoreBusy` when Native scope, data, ownership or operation verification fails; preserve source/stage and surface the concrete existing error/refusal without treating uncertain publication as absence.

**Preconditions:**
- New generation queue path is native-owned and never selected from a model payload.
- Retired source cannot be opened for normal writes; stale/current pointer mismatch refuses.

**Postconditions:**
- FIFO/capacity6/session ownership hold across profile windows.
- Every dispatch path including retry/review-pane/Q&A launch observes migration holds; no maintenance step invokes a provider.

### 3.7 `createMergedChatSessionStore`

```typescript
createMergedChatSessionStore(primary: ChatSessionStore, legacy: ChatSessionStore): ChatSessionStore
```

**Parameters:**
- `primary: ChatSessionStore` — Destination stores within the current generation.
- `legacy: ChatSessionStore` — Only another current-generation store, never the writable source archive.

**Returns:** `ChatSessionStore` — Existing owner-preserving merge for current-generation roots.

**Errors:**
- `WriteRefusedError` when Native scope, data, ownership or operation verification fails; preserve source/stage and surface the concrete existing error/refusal without treating uncertain publication as absence.

**Preconditions:**
- Source discovery uses non-repairing reads; generic get() must not repair source files during snapshot.
- Exactly one physical active owner per imported logical session; ambiguous owners block activation.

**Postconditions:**
- Keep source archives outside active Q&A mutation routing.
- Preserve logical IDs and canonical request/decision hashes; duplicates/unknown versions stay retained and visibly recoverable, never merged by timestamp.

### 3.8 `createChatPanelHost`

```typescript
createChatPanelHost(deps: ChatPanelHostDeps): ChatPanelHost
```

**Parameters:**
- `deps: ChatPanelHostDeps` — Existing host dependencies extended by private generation status/import recovery actions.

**Returns:** `ChatPanelHost` — Existing host and composer with migration status/recovery.

**Errors:**
- `Error` when Native scope, data, ownership or operation verification fails; preserve source/stage and surface the concrete existing error/refusal without treating uncertain publication as absence.

**Preconditions:**
- Native generation and import projection guard restoration, provider association, ordinary/Q&A admission and resume/observer launch paths.
- Only installed host code can release a migration hold.

**Postconditions:**
- Keep all drafts/history/tabs/read-only decisions and independent tool/workflow approval contracts.
- Do not restore source permission grants; unknown provider handles cannot auto-reattach. Explicit safe fresh-context recovery is available.

## 4. Data model changes

### 4.1 `ChatStorageGeneration` — new

Proposed private native domain: generationId, repoKey, canonical chatHome, per-profile active session roots, attachment/lock/queue paths, native birth and release reference. One active generation per repository across profiles preserves capacity6; each profile retains its original visibility/ownership. A native-derived generation namespace separates destination roots from all source roots. Versioned registration derives its physical roots from actual host identity plus verified generation, never caller-selected roots. Legacy sources do not become complete historical inventory. Compatibility: no pointer means existing behavior until an explicit migration; once source is retired, missing/corrupt pointer is a refusal/resume condition, never a fallback. Concrete proposed layout: <insrcHome>/chat-generations/<repoKey>/<generationId>/ is the chatHome; its chat-queue/<repoKey>.sqlite is the shared queue, chat-sessions/global and chat-sessions/workspaces/<workspaceKey> are native active roots, and profile-specific fallback is chat-sessions/profiles/<profileKey>/<workspaceKey>. Attachments and locks are chatHome/chat-attachments, chat-locks and chat-file-locks. A pointer under <insrcHome>/chat-queue/<repoKey>.active.json selects the generation. repoKey/workspaceKey/profileKey derive from canonical native repo/workspace/extension-profile identities, not user payload paths. Generation-aware native registration derives only these active roots and records the real first creation; legacy formats retain their original derivation. Sources shared with another repo/profile are not assigned new execution ownership: preserve read-only representations until unique native ownership is verified or explicit fresh-context recovery occurs; never retire another repo's queue implicitly.

**Call sites:**
- `vscode-plugin/src/chat/chat-queue-setup.ts`
- `vscode-plugin/src/chat/qa-storage-inventory.ts`
- `vscode-plugin/src/extension.ts`

### 4.2 `LegacyMigrationReceipt` — new

Proposed closed versioned journal: migrationId, source repo/profile identities, source schema/version/data-version and logical dump digest, captured boot/PID domain and writer observations, raw synchronized backup manifest, destination generation, per-item mapping, stage and source retirement/publication receipts. Stages discovered/backed-up/staged/source-retired/published/verified plus explicit prepublication abort. One migration owns one destination and many preserved snapshots/import records. No stage claims historical source completeness or remote exactly-once delivery. Native-discovered current stores and every queue/session/attachment reference define required import coverage; unreadable, unknown referenced roots, missing assets, conflicting physical owners or unstable source bytes refuse publication. Newly found sources require a separate recorded import; originals remain untouched/retained. Use a version1 closed journal with UUID migration/generation IDs, original source schema and source digest/version vector, captured native scope, destination identity, per-item manifest chunk references, stage and retirement/publication receipts. Large item sets are streamed into bounded validated chunks; bounds must cause an explicit refusal, never truncation. Receipt files contain only needed private metadata and use native ownership/no-symlink/exclusive-write/fsync checks. Logs contain counts/reason codes and hashes, not answer/draft/attachment bodies.

**Call sites:**
- `vscode-plugin/src/chat/qa-queue-schema.ts`
- `vscode-plugin/src/chat/qa-cutover-census.ts`
- `vscode-plugin/src/chat/chat-queue-store.ts`
- `vscode-plugin/src/chat/session-store.ts`

### 4.3 `PreservedSourceSnapshot` — new

Immutable source evidence: SQLite VACUUM snapshot with logical comparison and integrity check; non-repairing copies of heads, committed rows, checkpoints, drafts, recovery sidecars, torn/orphan bytes and referenced attachments with digests and custody. Do not normalize unknown data, clear a lock, prune source files or edit birth metadata. Preserve source alternative copies and original IDs/decision bytes. Use native repo/profile/workspace/global discovery plus reference closure; discovery is not proof no other historical footprint ever existed. Every visible/referenced source item must have a verified destination representation or explicit retained read-only recovery entry; otherwise migration is not complete. Historical transcript/Q&A bytes are not rewritten merely to change attachment paths. Copy each referenced attachment into destination custody and keep a native-only exact source-reference/content-hash to destination-blob mapping; active readers resolve legacy references through that mapping. Current mutable queue references may be remapped only with the original field values retained in the migration receipt. Validate IDs, size/hash and containment; a browser cannot supply a resolver path. Prove destination access after source removal in fixtures, while actual rollout retains source evidence. Global/foreign/duplicate source chats keep original identity and a read-only recovery view until ownership is unambiguous; publication cannot silently omit a referenced or visible item.

**Call sites:**
- `vscode-plugin/src/chat/session-store.ts`
- `vscode-plugin/src/chat/chat-queue-store.ts`
- `vscode-plugin/src/chat/qa-storage-inventory.ts`

### 4.4 `ImportedWorkHold` — new

Proposed private destination ledger keyed by migrationId and source item key with original state/sequence/window/turn/session IDs, source receipt hashes, destination mapping and explicit disposition. Preserve every queue row and original order/content/attachments/retry counters. Do not carry legacy epochs, PIDs, permission grants or auto-execution authority. All imported unfinished work starts held; never-started rows may be resumed only by an explicit scoped human action; attempted/processing/uncertain work has distinct warning and explicit skip/resend/fresh-chat recovery. Original state remains in immutable receipts even when destination status is 'needs review'. Current execution occupancy may retire only with positive current process proof; absent/missing legacy lifetime cannot be converted to success. A separate fresh native context is the safe escape when old context cannot be verified. Guard holds before provider association/reattach as well as every queue claim and native spawn; retain capacity/FIFO fences.

**Call sites:**
- `vscode-plugin/src/chat/chat-queue-store.ts`
- `vscode-plugin/src/chat/chat-queue-setup.ts`
- `vscode-plugin/src/chat/chat-panel.ts`

### 4.5 `SourceRetirementAndActivePointer` — new

Proposed ordered cross-store protocol: synchronize verified staged generation and journal first; under native maintenance install durable one-way source DML retirement fences/receipt in one source SQLite transaction (retain schema3, no fake v4 label), then atomically publish/fsync a versioned native active-generation pointer. Old clients cannot register the retirement writer function and cannot write; new host validates pointer and exact target receipt before opening. Crash after retirement before pointer means resumable forward publication, not replay or data loss. Prepublication abort is allowed only with proof destination was never published/used and source data did not advance; after publication use forward recovery, never overwrite with an old backup. Uncertain publication re-inspects the same migration ID. No file swap over live WAL/SHM and no raw database repair instructions.

**Call sites:**
- `vscode-plugin/src/chat/chat-queue-store.ts`
- `vscode-plugin/src/chat/qa-host-admission.ts`
- `vscode-plugin/src/extension.ts`

### 4.6 `ReleaseQualificationCatalog` — new

Proposed bounded closed-schema catalog packaged in the reviewed installed extension artifact; trust comes from that artifact's approval/installation, not a workspace JSON asserting approval. Bind exact final product-source and host payload manifest, all required qualification proof hashes/current human rollout BUILD approval, supported platform/native tuple/model/effort/permission and version. Separate product payload digest from generated catalog/approval evidence to avoid self-hash/approval cycles; no blanket source exclusion. Existing completed S004/503.7627ms exception is historical and does not qualify new code. Fresh installed runtime inspection includes launcher, executable and interpreted package, serialized outside UI hot paths, with launch-scoped freshness/invalidation; a cached --version alone cannot authorize. Define and test exact race/freshness limits; uncertain runtime update refuses spawning. Missing/invalid catalog disables new authoring while preserving restore/recovery/ordinary chat where safe.

**Call sites:**
- `vscode-plugin/src/chat/qa-authoring-readiness.ts`
- `vscode-plugin/src/extension.ts`
- `vscode-plugin/src/chat/chat-queue-setup.ts`

## 5. Diagrams

- [ER model](./er-model.html)
- [Sequence diagram](./sequence-diagram.html)

## 6. Error paths

**Error cases**

- **Live or unverified writers** (recoverable)
  - Detection: Native census/maintenance ownership detects active or unknown host/CLI/group/lease.
  - Response: Refuse cutover; do not kill unrelated sessions or clear receipts. Operator closes sessions and rechecks the same operation.
  - User impact: Data stays available; explain the blocking category.
- **Missing legacy coverage** (recoverable)
  - Detection: Source schema3 has no genuine birth/footprint metadata.
  - Response: Use snapshot/import into a genuinely new registered generation, never fabricate historical coverage.
  - User impact: No reset or retrospective certification.
- **Missing or ambiguous source data** (recoverable)
  - Detection: Native discovery, reference closure and non-repairing validation detect unreadable roots, missing assets, corrupt/unknown heads, conflicting owners or symlinks.
  - Response: Refuse publication unless every required source item has a verified active or explicit read-only recovery representation. Preserve all raw bytes; never normalize unknown data away.
  - User impact: No silent loss of chats, drafts or attachments.
- **Snapshot drift or destination failure** (recoverable)
  - Detection: Source data-version/digests change, or destination integrity/count/digest/fsync/rename checks fail.
  - Response: Retain source/stage and resume only after revalidation; do not combine snapshots or show a partial import as complete.
  - User impact: Migration waits without losing edits.
- **Uncertain legacy execution** (recoverable)
  - Detection: Legacy processing/retry/resume/observer/grant records cannot be bound to a current verified actor.
  - Response: Retain original receipts and keep destination work held. Guard provider association, restore and every claim/spawn. Explicit safe fresh-context recovery, copy/export, skip or warned resend remains available; no inherited grants/epochs.
  - User impact: Composer remains usable; migration does not duplicate provider work.
- **Interrupted publication** (recoverable)
  - Detection: Source retirement receipt and active pointer disagree or publication outcome is unconfirmed.
  - Response: Resume forward using the same journal and verified stage. Never fallback to a retired queue. Prepublication abort requires proof destination was never published/used; after publication never overwrite new writes with old backup.
  - User impact: Show needs-resume with recoverable data.
- **Old client writes to retired source** (recoverable)
  - Detection: A source retirement DML fence or generation guard rejects the client.
  - Response: Require updated client/current verified generation. Keep source schema3 truthful and fences intact.
  - User impact: No stale client corrupts active data.
- **Invalid catalog or runtime tuple** (recoverable)
  - Detection: Closed-schema catalog, payload/source/evidence/approval or full installed artifact/package probe mismatches. A launch-scoped preparation is invalidated by path/file changes or cannot establish current scope.
  - Response: Disable new authoring or refuse that spawn; preserve ordinary chat and recovery. Full hashing runs in owned asynchronous preflight before each actual launch, not every synchronous current() call. Final launch guard consumes scoped preparation and rechecks identity/invalidation. No cached version-only or atomic external filesystem guarantee is claimed.
  - User impact: Explain unavailable capability; retain a reserved producer barrier rather than silently rerun ordinary.
- **Stale final qualification or failed installation** (recoverable)
  - Detection: Merged source/payload, current selected native tuple, new performance measurement or installed VSIX differs from approved evidence.
  - Response: Requalify final rollout bytes. Old503.7627ms exception is exact-run only. Report actual install/publication failure; do not post unpublished links or call fixtures an installed GUI pass.
  - User impact: No stale or uninstalled release is advertised as active.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Empty legacy queue | Preserve metadata and sources; no retrospective native-birth shortcut. |
| Never-started queued rows | Import exact order/content under hold; explicit scoped Resume may release only positively never-started items. |
| An uncertain attempt precedes corrections | Keep the attempt held and same-session FIFO; explicit independent fresh-chat recovery is available. |
| Saved drafts and terminal Q&A outcomes | Preserve canonical identity/hash/decision bytes and text; execution bindings and permissions are separate. |
| Multiple profiles/workspaces | Preserve profile visibility and physical ownership, share repository capacity6, register destination roots before writes. |
| Later-discovered legacy source | Leave originals intact and require a separately recorded import; prior discovery is not global historical completeness. |
| Duplicate operations after timeout | Use the same migration/action ID and re-inspect receipts; never create another copy or dispatch. |
| Destination has new writes | Forward recovery only; no automatic restore or downgrade to an older source snapshot. |
| Unqualified provider selection | Before producer reservation, omit Q&A authoring while ordinary chat continues; post-reservation mismatch keeps explicit recovery. |
| Installed GUI unavailable | Record unverified and block installed rollout success; browser/fixture proof does not replace it. |

**Invariants to preserve**

- Immutable decisions, current target/owner/CAS, committed-prefix checks and independent permission/workflow gates remain unchanged. [[c1]]
- FIFO, no-overlap and repository capacity6 remain transactional across profiles/windows. [[c2]]
- A native birth is genuine new-queue creation; the untracked legacy source stays historically untracked. [[c2]]
- Timeout/heartbeat/PID absence cannot become a fabricated no-child or delivery-success proof. [[c2]]
- Physical ownership and native paths never come from browser/model messages or timestamp preference. [[c2]]
- Exact source/current approval/runtime/model/effort/permissions and writable capability remain required; no global MCP/config mutation or direct cloud REST. [[c1]]
- Snapshot reads cannot repair source bytes; retention cannot delete evidence/drafts/attachment custody while recovery is unresolved. [[c2]]

## 7. Test strategy

**Test framework:** `node:test + node:assert/strict with TypeScript/tsx and repository-owned coordinator; existing real SQLite/filesystem/PID-namespace and Chrome/VS Code fixture patterns. No provider parallelism. Local standalone acceptance mapping:ac1 preservation,ac2 execution custody/recovery,ac3 qualified authoring,ac4 verified release/install; derived from the user-approved rollout scope rather than a parent Epic.`

**Test levels**

- **unit** — Reject forged/stale authority and prove bounded deterministic private contracts.
  - Subjects: `release catalogs require exact payload source evidence approval and native tuple bindings`, `migration receipts and imported holds reject stale forged and conflicting commands`, `runtime preparations invalidate on installed artifact scope changes without enabling from version alone`
  - Fixtures: `Closed valid/invalid catalog and journal fixtures; actual source hashes with altered inputs; no synthetic approval accepted in production.`
- **integration** — Preserve native data/custody and transactional safety through actual failure boundaries.
  - Subjects: `legacy migration preserves every source chat draft queue row attachment and immutable decision`, `legacy import never fabricates historical birth or adopts old execution and permission authority`, `native migration crashes reconcile source retirement and generation publication without loss or replay`, `generation routing and imported holds preserve same-session FIFO cross-profile capacity and independent recovery`, `real browser migration recovery preserves composer drafts IME focus and explicit resume intent`, `owned runtime probing keeps typing responsive while every actual launch rechecks qualification`
  - Fixtures: `Actual schema3 untracked queue and multi-profile/native session roots with ordinary/Q&A v1/v2, damaged/orphan/unknown data, source duplicates and attachment references.`, `Owned helper processes with SIGKILL/I/O injection at every declared backup/copy/retirement/pointer/fsync boundary, reached-point manifests, cold readers and closure proofs.`, `Real nonce/CSP/theme browser shell against actual native destination and queue; holds cross notification deadlines without repeated dispatch.`
- **live** — Qualify actual provider continuation and candidate VS Code behavior on the final merged source/runtime tuples.
  - Subjects: `Claude Codex and Vibe deliver migrated Q&A outcomes and explicit recovery only in their verified native contexts`, `isolated installed VS Code candidate restores migrated chats and preserves queued messages through restart`
  - Fixtures: `Serial actual installed CLI/OAuth adapters, exact selected production model/effort/permission tuples, all Submit/Reject/Cancel/correction and interrupted restart/skip/retry cases, independent permission observations and verified child closure.`, `Real installed VS Code candidate in an isolated user-data/extensions profile with native fixture data, never a live-user queue shortcut or forced shutdown. No GUI availability means blocked evidence.`
- **smoke** — Bind complete current release evidence without circular approval/install claims.
  - Subjects: `final merged rollout sources retain all required predecessor cases and approved companion renderings`, `qualified VSIX payload matches the approved product manifest and activation approval overlay`
  - Fixtures: `Canonical builds/typechecks/bundle/browser boundary checks, complete S001-S004 affected case identity sets and new migration tests; zero unaccepted fail/skip/missing/cancel.`, `Fresh 100-edit/40-tab bounded-history performance including generation/holds/probe interference with100/150/500ms targets. Old503.7627ms exception is historical only.`, `Deterministic release catalog generator tested before approval; after approval add only approved metadata/catalog envelope, verify unchanged product payload, install and perform production readback as an operational gate.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `legacy migration preserves every source chat draft queue row attachment and immutable decision`, `native migration crashes reconcile source retirement and generation publication without loss or replay`, `isolated installed VS Code candidate restores migrated chats and preserves queued messages through restart` |
| `ac2` | `legacy import never fabricates historical birth or adopts old execution and permission authority`, `generation routing and imported holds preserve same-session FIFO cross-profile capacity and independent recovery`, `real browser migration recovery preserves composer drafts IME focus and explicit resume intent` |
| `ac3` | `release catalogs require exact payload source evidence approval and native tuple bindings`, `runtime preparations invalidate on installed artifact scope changes without enabling from version alone`, `Claude Codex and Vibe deliver migrated Q&A outcomes and explicit recovery only in their verified native contexts` |
| `ac4` | `owned runtime probing keeps typing responsive while every actual launch rechecks qualification`, `final merged rollout sources retain all required predecessor cases and approved companion renderings`, `qualified VSIX payload matches the approved product manifest and activation approval overlay` |

## 8. Migration

**State before:** s1 analyze bundles c1/c2 ground the disabled host policy, native readiness/census, strict native-birth inventory and owner-preserving session stores. Actual read-only preflight found this repo queue schema3 with no qa_storage_birth/host entries. Sources include native current repo/profile stores plus global legacy roots and all queue/session/attachment references; no complete historical footprint is asserted. The completed S004 BUILD and its exact old latency exception remain historical. Branch has41local/35remote commits and three preview conflicts; unrelated installer edits must be preserved.

**State after:** A genuinely new registered chat generation contains verified representations of all required source data, explicit imported-work holds and independent destination attachment custody. Legacy SQLite data/schema stays preserved with a distinct durable retirement fence/receipt, not a fake native birth or fake v4 label. One validated native pointer selects the active generation. Unknown source formats/owners/lifetimes remain retained and recoverable, never executed by assumption. Only a final qualified installed payload with current approved rollout BUILD and exact runtime tuple may author new Q&A.

**Zero downtime:** no — **Data rewrite:** yes

**Steps**

1. Preserve a digest/status manifest of unrelated dirty work. Reconcile upstream on an isolated integration branch/worktree or another non-disruptive path, resolve the three chat integration conflicts, and merge with --no-ff on its own commit. Never stash/reset another active session's work blindly or force-push. If the dirty installer asset prevents safe integration, retain it and obtain the necessary handoff rather than commit unrelated changes. — ↩ rollbackable
2. Build the host policy/catalog generator, native generation/import protocol, private migration holds/recovery and offline maintenance entrypoint under the approved PLAN. Keep actual production authoring disabled while implementing. Derive paths from native repo/profile/context capture; do not accept a browser roots/completeness token. Extend native registration to genuine generation roots without accepting fake source birth. — ↩ rollbackable
3. Qualify the final merged product and candidate VSIX in isolated native fixtures/profiles: all affected predecessor and new cases, actual serial selected CLI tuples, crash/retention/browser/GUI and100/150/500ms reference budgets. Candidate testing has a separate test-only composition that cannot enable a production install. Freeze product sources/payload and catalog generator; then obtain human rollout BUILD approval. The previous503.7627ms waiver does not authorize a new failing measurement. — ↩ rollbackable
4. After BUILD approval, generate only the deterministic release approval/catalog overlay and verify the application payload bytes remain exactly the qualified payload. Record VSIX digest, installed-runtime tuple and approval bindings. Install the exact approved package/profile and prepare an operator handoff; package installation alone does not migrate or activate a queue. — ↩ rollbackable
5. Operator closes supported VS Code/Claude/Codex/Vibe sessions for the affected native domain, including this chat, and runs the approved offline helper. The helper acquires native maintenance ownership, positively observes supported writers/groups/receipts, and refuses active/unknown ownership. It does not terminate unrelated processes, alter MCP/auth configuration or remove locks. Capture scope and classify unknown historical receipts as unknown. — ↩ rollbackable
6. Discover actual native repo/profile/workspace/global source stores and close every source queue reference to a concrete representation. Take synchronized SQLite VACUUM/integrity/logical snapshots and non-repairing copies of heads, rows, drafts, checkpoints, sidecars, orphan/torn bytes and attachments. Record source identity/digests/counts and recheck drift. Refuse unresolved references, unreadable or ambiguous owners; originals and all alternative/raw evidence remain retained. Discovery is bounded operational scope, never retrospective historical certification. — ↩ rollbackable
7. Stage a separate native-owned generation under its own chat domain. Create a new schema3 queue with genuine native birth/registration and convert only that supported destination through existing native schema4 cutover. Copy/validate active session representations and destination-owned attachments; preserve logical identity/order/content/immutable decisions and record every transformation/mapping. Do not expose source archives as mutable active ports. Unknown content has a visible read-only recovery representation or blocks completeness; source bytes are not silently repaired. Preserve immutable transcript/Q&A rows byte-for-byte where supported. Use the host-owned exact-reference/content-hash attachment alias map so copied blobs remain accessible without rewriting historical rows. Sources with unresolved cross-repo/profile ownership remain visibly read-only with explicit fresh-context recovery; do not seize another queue or hide its data. — ↩ rollbackable
8. Install private imported-work holds before any destination becomes visible. Do not turn old epochs/PIDs, processing checkpoints, native resume handles, approvals or grants into current ownership. Preserve original state in receipts; guard restoration/observer/provider association and all claims/spawns. Explicit Resume may target verified never-started rows; attempted/uncertain work uses separate warned actions and safe fresh-context recovery. No provider is invoked by maintenance. — ↩ rollbackable
9. Synchronize and verify the complete staged generation, copied attachments and journal first. In one owned source SQLite transaction install the distinct DML retirement fences and matching destination/journal receipt while keeping source schema3 and application rows intact. Durably sync the receipt, then atomically publish/fsync the versioned native active-generation pointer. Do not swap a file over live WAL/SHM. A crash between retirement and pointer publication resumes the same verified journal forward; do not fall back to old writers. — ✕ non-rollbackable
10. Restart updated hosts, validate pointer/retirement/stage and exact release/native capabilities, and verify actual installed readback: preserved chat/draft/queue/attachment counts and hashes, no unexpected dispatch, theme/keyboard/IME/recovery behavior and current provider tuple. Migration status remains visible with icon-only accessible controls; composer and recovery remain usable. Human actions releasing holds are generation/revision/action-ID scoped and idempotent. Missing verification keeps new authoring off and retains evidence. — ✕ non-rollbackable
11. Before publication, an explicit abort may remove only verified-owned staging and restore ordinary source availability only with proof no destination was published/used and source did not advance; retain backup/journal. After publication or any destination write, use forward recovery and explicit source archive/import tools. Never overwrite active data with an old backup or delete original source/attachment evidence as part of rollout. Finish remote publication/tracker attachments only after their commits exist remotely. — ✕ non-rollbackable

**Backward compat:** Existing API defaults and normal schema3 behavior stay unchanged before explicit migration. Existing supported born-registered schema4 queues retain their verification path. Retired sources refuse old writers with update/reload guidance; they are not mislabeled as new schema4 stores. Active generations use explicit versioned host selection and native registration; no pointer/generation mismatch fallback to an old writer. Preserve original chat IDs and data where unambiguous, quarantine unsupported/ambiguous execution, retain profile visibility and expose all retained data/recovery instead of silently selecting timestamps. Tool/workflow permissions remain separate. Package downgrade disables authoring/refuses unsupported current generations; no automatic data downgrade.

## 9. Alternatives considered

### 9.1 a1: Verified copy into a new registered generation — **CHOSEN**

Snapshot legacy data, import into a genuinely new storage generation, then retire the old queue and publish one active generation.

Reuse existing snapshot/fencing/native readiness primitives without pretending the legacy queue was born registered. Discover native current repo/profile/global session stores and resolve every source queue reference. Preserve immutable raw backups and a digest/count mapping for every imported item. Build a separate generation with a real new native birth and generation-scoped registered physical roots. Preserve logical chat and outcome identities where unambiguous; copy attachments into destination custody and retain original bytes/alternate copies. Import unfinished/uncertain execution behind an explicit migration hold with no automatic resume, provider association or resend. Under exclusive native maintenance, durably fence the legacy queue before atomically publishing the validated generation pointer; a journal makes every interrupted stage resumable. A release-bound catalog and installed-runtime probe then feed existing host readiness; unknown capability leaves recovery usable and authoring off.

### 9.2 a2: Explicit in-place legacy adoption epoch

Preserve the current physical queue and roots but add a separate legacy-adoption provenance/registration epoch before schema4 conversion.

Keep immutable pre-adoption backups and introduce a new native provenance format that distinguishes legacy adoption from genuine birth. During native exclusive maintenance, fence old connections, enumerate source stores and quarantine unknown work, establish a forward-only registration epoch and qualify the actual in-place conversion. Preserve historical coverage as unknown rather than relabel it complete. Existing readers, writer checks and cutover authority must explicitly understand this new provenance class; unknown-root discovery cannot silently expand certified historical coverage.

**Rejected because:** A2 can preserve bytes and paths but introduces a new provenance class into existing coverage/cutover assumptions and complicates safe ownership of historical unknown work. It offers no reduction in offline or native qualification requirements, so the isolated new generation is preferable.

## 10. UX

- [UX mock](./ux-mock.html)

## 11. References

- **[[c1]]** `analyze-bundle` `s1.analyzeBundles[0]`
- **[[c2]]** `analyze-bundle` `s1.analyzeBundles[1]`
- **[[c3]]** `code` `vscode-plugin/src/chat/qa-storage-inventory.ts`
- **[[c4]]** `stakeholder` `User rollout scope, 2026-12-20` — "Preservation-first migration for existing chats"
- **[[c5]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S004/BUILD.md`
- **[[c6]]** `doc` `docs/structured-qa-recovery.md`
- **[[c7]]** `code` `vscode-plugin/src/chat/qa-queue-schema.ts`
- **[[c8]]** `code` `vscode-plugin/src/chat/qa-authoring-readiness.ts`
