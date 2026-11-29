<!-- insrc:artifact LLD-2846f076fd5f785f-s2 -->

# LLD: STORY-2846f076fd5f785f-s2 — List panel caps, previews, delete, and relevance search (menu cap 10)

## Summary

**Epic:** `linked-scratchpads-vs-code`
**HLD base run:** `wf-1795803141296-eodyo2`
**HLD effective hash:** `6a3ff5cbf2ff...`
**Tracker:** [insors-ai/insrc#390](https://github.com/insors-ai/insrc/issues/390)

S002 makes the scratchpad list searchable and scannable: up to20cards with three saved-body lines and per-row delete, plus10recent pads in the chat menu. A private daemon index supplies real titles and complete saved-text matching without reparsing files when the list renders. Cards continue to open the S001 editor, and deletion preserves its dirty, pending and recovery protections. This revision permits narrowly scoped native validation scheduling and editor-open readiness maintenance after combined-load qualification failed. All existing typing/search limits, independent validation, source preservation and recovery protections remain required; passing measurements are still outstanding.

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

**Stories covered:** `s1`

S001 owns native Milkdown rendering, locks/selection Send, sc1 identity, recovery, native Save/Undo/Redo and versioned synchronization. Its approved acceptance-only LLD preserves300msidle,150msmedian render and1500msordinary p95/latest sustained/burst/resumed ack,1MiBsource/2MiBmessages. S002 reuses all these surfaces and must requalify them under its new scan/ingestion load. The user explicitly authorizes proposing a narrow exception to S002's original no-native-changes scope: scheduling/performance and exact-pane open-readiness maintenance only. No transfer of sc1 ownership or feature redesign, no weakening validation, no new renderer/undo protocol. Existing built task records and failures remain historical; changes require revised LLD and plan human approval before build.

**Sources:**
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/LLD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/BUILD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/TESTS.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/LLD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/PERFORMANCE-BLOCKED.json

## 2. HLD context

> See **HLD-2846f076fd5f785f** § 2. Framework summary

**Rollout phase:** Phase B2 — List, find, dated entries, lifecycle
**Owns:** `sc3` (ScratchpadListReadModel)
**Consumes:** `sc1` (ScratchpadRef)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Milkdown + Crepe hosted in one VS Code CustomTextEditorProvider pane is private to s1. It owns rendering/editing, per-pane lock/pencil controls, explicit selection Send popup, versioned transaction/document synchronization, local asset packaging and TextDocument lifecycle integration. It preserves the .md file and sc1 identity, replaces the old textarea/save protocol atomically and retains browse/new/delete/send/list-refresh behavior. Locked mode keeps selection and Send available; a custom tooltip may be needed because default formatting toolbars can hide when read-only. No s8 attachments, s7 metadata persistence, backlinks or search ranking are implemented here. — owns `sc1`
- `s3`: Find-in-note's match highlighting, wraparound navigation, and collapsed-section reveal operate entirely on the open editor's live text buffer — no cross-story data or contract is produced or consumed.
- `s4`: The entry-boundary/timestamp Markdown convention, day-grouping, and the Undated bucket are private to how one note's content renders; no story downstream of s4 in the Epic's dependency graph consumes dated-entry structure, so it is not exposed as a shared contract.
- `s5`: The link-target picker UI and the qualified-target Markdown syntax (percent-encoded target segments, versioned, per the HLD's resolved open question) are private to s5; sc2 exposes only the resolved-reference and backlink-query shape s6 consumes, not the authoring UI or syntax. — owns `sc2`
- `s6`: The backlink view's grouping-by-source-note rendering, on the pad and on file/symbol surfaces, is private UI; no story is downstream of s6 in the Epic's graph, so it exposes no further contract.
- `s7`: The archive/restore state machine, the permanent-delete confirmation flow, and the decision of where stable ID/repo-association/archive-state are actually persisted are private to s7; it extends sc1's bare ScratchpadRef with lifecycle state but does not re-expose that lifecycle representation as a further contract, since s8/s9/s10 only need sc1's identity.
- `s8`: The attach-to-turn picker UI, the removable-preview rendering, and revision-pinning for a queued turn are private to s8; it consumes sc1 to cite the note and exposes no further contract, since only s9 depends on s8 and s9's own need (provenance link) is satisfied by sc1 directly.
- `s9`: The promote-to-draft action's brainstorm/ISSUE routing and idempotent-retry handling are private to s9; no story is downstream of s9 in the Epic's graph.
- `s10`: The tag-filter UI and starter-template catalog are private to s10; it extends sc3's list read-model with the tags field but no story is downstream of s10 in the Epic's graph.

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `ScratchpadListReadModel`

```typescript
interface ScratchpadListCapabilities { readonly protocolVersion: 1; readonly acceptedVersions: readonly [1]; readonly maxNoteBytes: 1048576; readonly maxQueryBytes: 512; readonly menuLimit: 10; readonly panelLimit: 20; readonly titleDisplayCharacters: 128; readonly previewDisplayLines: 3; readonly previewPrefixBytes: 16384; readonly maxResponseBytes: 2097152; }
type ScratchpadListQueryRequest = { readonly protocolVersion: 1; readonly requestId: string } & ({ readonly surface: 'menu'; readonly limit: 10 } | { readonly surface: 'panel'; readonly limit: 20; readonly search?: string });
interface ScratchpadListCard { readonly ref: ScratchpadRef; readonly titleDisplay: string; readonly titleTruncated: boolean; readonly previewText: string; readonly previewTruncated: boolean; readonly mtime: number; readonly size: number; readonly sourceDigest: string; }
interface ScratchpadListResult { readonly protocolVersion: 1; readonly requestId: string; readonly indexEpoch: string; readonly generation: number; readonly status: 'ready' | 'indexing' | 'degraded'; readonly complete: boolean; readonly entries: readonly ScratchpadListCard[]; readonly totalMatches: number; readonly totalNotes: number; readonly unavailableCount: number; readonly reconciledAt: number; readonly issueCounts: Readonly<Partial<Record<'unreadable' | 'unsafe' | 'invalid-utf8' | 'oversized' | 'changed-during-read', number>>>; }
interface ScratchpadListReconcileRequest { readonly protocolVersion: 1; readonly requestId: string; readonly refs?: readonly ScratchpadRef[]; }
interface ScratchpadListReconcileResult { readonly protocolVersion: 1; readonly requestId: string; readonly indexEpoch: string; readonly generation: number; readonly status: 'ready' | 'indexing' | 'degraded'; }
interface ScratchpadListCancelRequest { readonly protocolVersion: 1; readonly requestId: string; }
interface ScratchpadListCancelResult { readonly protocolVersion: 1; readonly requestId: string; readonly cancelled: boolean; }
interface ScratchpadListError { readonly code: 'InvalidParams' | 'UnsupportedVersion' | 'IndexUnavailable' | 'QueryTimedOut' | 'QueryCancelled' | 'Busy'; readonly message: string; }
interface ScratchpadListReadModel { capabilities(): Promise<ScratchpadListCapabilities>; query(input: ScratchpadListQueryRequest): Promise<ScratchpadListResult>; reconcile(input: ScratchpadListReconcileRequest): Promise<ScratchpadListReconcileResult>; cancel(input: ScratchpadListCancelRequest): Promise<ScratchpadListCancelResult>; }
```

**Parameters:**
- `input: ScratchpadListQueryRequest | ScratchpadListReconcileRequest | ScratchpadListCancelRequest` — Closed protocol1requests to proposed scratchpad.list.query/reconcile/cancel; capabilities takes no params. Server uses trusted IPC connection for ownership, never a caller-supplied connection identity or filesystem root.

**Returns:** `ScratchpadListCapabilities | ScratchpadListResult | ScratchpadListReconcileResult | ScratchpadListCancelResult` — Exact method-specific DTOs above. Query counts precede limit; totalMatches counts only successfully indexed notes when complete=false and UI explicitly labels incomplete results. Complete=true only for ready authoritative inventory with unavailableCount0. JSON-RPC errors use ScratchpadListError codes; generic old-server MethodNotFound is handled as unsupported capability. Semantic sc3 retains full non-lossy title/first-three-body-lines privately; card transport is separately named and deliberately presentation-bounded.

**Errors:**
- `InvalidParams` when Unknown fields, version!=1, unsupported scope, limit not10/20, nonstring/over512UTF8-byte query, >16terms, malformed refs or >20reconcile refs.
- `MethodNotFound / UnsupportedVersion` when Old daemon lacks capability; show update/retry state and do not fall back to disk scans or claim no results.
- `IndexUnavailable / QueryTimedOut` when DB failure, interrupted startup reconciliation or5second query deadline; show visible incomplete/unavailable status, retain original files and last rows only if explicitly stale.

**Preconditions:**
- Consume unchanged sc1 home scope and validated basename identity; only saved bytes under the daemon's fixed ~/.insrc/scratches root are indexed.
- Proposed new src/shared/scratchpad-list.ts holds serializable DTOs; preserve vscode-plugin/src/chat/scratch-identity.ts re-export compatibility when factoring sc1 type. Backend must not import plugin or vscode runtime.
- Expose protocolVersion1 through proposed scratchpad.list.capabilities before querying; atomic handshake identifies accepted versions and maxNoteBytes1048576, maxQueryBytes512, menuLimit10, panelLimit20. Old clients ignore new methods; new clients show actionable unavailable state with New/open existing native functions intact.
- All methods parse exact closed shapes (additionalProperties=false at every object); unknown surface/version/field fails InvalidParams. requestId is1..64ASCII alphanumeric/underscore/hyphen characters and unique among outstanding requests on that trusted connection. ref is exactly{repo,stableId}, repo equals HOME_SCRATCHPAD_SCOPE, stableId matches the shared guarded supported basename and <=255UTF8bytes; no relative path, arbitrary scope, traversal or active-workspace inference. Reconcile refs is optional or1..20unique valid refs; absent means coalesced inventory reconciliation, not a full-body reparse.
- Numbers are finite safe integers where counts/size/generation are used, nonnegative; mtime/reconciledAt finite nonnegative milliseconds. Enforce entries<=surface limit, unique refs, sourceDigest64lowercasehex, titleDisplay<=128Unicode codepoints, previewText<=16384UTF8bytes, status/issue enums exact, count relationships(totalMatches<=totalNotes; entries<=totalMatches; unavailableCount<=totalNotes). complete matches status/availability invariants. Client revalidates untrusted responses and fails visibly, never treating invalid data as empty success.

**Postconditions:**
- Implement proposed private LMDB named databases scratchpadListRow and scratchpadListMeta in existing daemon-owned store lifecycle. One scope has0..N rows; one (scope,stableId) owns at most one derived row. No Entity, repo registry allocation, Lance embedding, graph relationship, default search inclusion, CLI/JetBrains UI, or cloud/LLM use.
- A row contains schemaVersion1,ref,validated basename,source identity(dev,ino,size,mtimeNs,ctimeNs), SHA256 of complete bytes, title,previewLines,foldedTitle,foldedBody and readability status. Persist derived rows and generation atomically; an error invalidates prior searchable content rather than serving old text as fresh. Never store drafts or recovery bytes.
- Daemon watches only immediate supported .md children of fixed home root; root/file symlinks, directories, traversal, special files and disallowed names are refused using no-follow descriptor reads and before/after identity checks. Factor/reuse existing guarded ScratchStore read semantics in a shared vscode-free helper rather than weaken or fork them. Root absent is a valid empty corpus; permission/symlink root is an error. Never enroll root as a repo.
- Start watcher before initial inventory; process reads serially with a coalesced latest-per-id queue and cancellation tokens so stale parse completion cannot resurrect removed/replaced files. Each source read is <=1MiB+1byte; >1MiB is visibly unavailable without truncating searchable body. Cold startup reconciles all current inventory and removes missing rows before status ready. Indexing/partial results carry status and incomplete count wording.
- Watch events debounce100ms per id. Full directory+stat reconciliation every10seconds and before a query when last reconciliation is older than10seconds; unchanged strong identity skips body reads. Root replacement/watch failure switches degraded and retries root watch. Save/create/delete refresh calls proposed scratchpad.list.reconcile with validated refs and awaits committed generation, so same-window refresh sees its saved mutation. External changes converge within10seconds plus ingestion; current I/O error is surfaced until recovered. Query never reparses the whole corpus.
- Query runs in daemon-owned read worker(s) at one pinned committed indexEpoch/generation; updates cannot mix within a response. Scan the complete cached normalized title/body rows before result capping, maintaining only top20and counts in memory. Main daemon thread owns trusted(connection,requestId)->job, queue, deadline, single terminal response and cancellation. One active/one latest queued job per client; at most2executing and32queued globally, excess returns Busy. Superseded/client-disconnected jobs cancel automatically; explicit cancel is restricted to that same connection. Worker checks cancellation between rows and bounded scan batches, releases pinned reader/iterator in finally, and acknowledges cancellation. Main discards late results for a cancelled job and never sends a second terminal response. A nonresponsive worker is terminated/recreated after500mscancel grace without cancelling unrelated accepted writes; query timeout remains5seconds. Store-worker open/close/health lifecycle uses existing daemon ownership and isolated test stores.
- Title extraction is deterministic from saved Markdown: use its leading top-level H1 block (ATX '# ' or Setext '=') if present after optional BOM/blank lines, preserving its text and Unicode rather than slugifying; leading fenced code is not a title. Otherwise use exact basename without .md, with no claim to reconstruct a lost typed title. S007 can later supply authoritative metadata behind same sc3 shape. Do not write/normalize the note.
- For generated H1 notes, body begins after leading title block and separator blank lines; otherwise body is all content. Semantic sc3 projection privately retains the complete non-lossy title and first-up-to3physical body lines, including interior blanks and CRLF boundaries. Transport maps to ScratchpadListCard: titleDisplay first127Unicode codepoints plus one ellipsis when full title exceeds128, otherwise unchanged; titleTruncated is exact. previewText is a UTF8-boundary-safe prefix(up to16384bytes) of those first3physical lines, previewTruncated records any omitted prefix suffix; render it with preserved line breaks and a three-visible-line clamp, no512-character-per-line cutoff. The transport prefix exceeds realistic visible3line content and is only a response/memory bound, not source/index truncation. Opening the note reveals complete content. Search always uses complete saved normalized title/body through1MiB, never transport title/preview, never8192-character doc-search cap.
- Search is lexical only: normalize NFKC then Unicode lowercase, trim/split whitespace into <=16terms; every term must occur as literal substring in title or body. Title tier0 when every term occurs in title, otherwise matching tier1. Sort tier ascending,mtime descending,stableId ascending using locale-independent comparator. Empty/whitespace search sorts mtime then stableId. Search whole scope before taking20; menu query has no search and limit10. No regex evaluation, recency pre-cap, semantic ranking or automatic context insertion.
- Human-accepted S002 qualification: warm daemon search-query p95<=1000ms and last-keystroke-to-visible-results p95<=1500ms, including150msdebounce, query execution, IPC and rendering. These replace the old250/500msproposals and are acceptance targets, not measured results. Qualify1000saved notes/64MiB aggregate plus20full1MiB notes with a fixed query set and full-corpus scan. No hard corpus-count cap; index progress/error remains explicit. Preserve S001150msrender/1500msack typing budgets independently; search timing is not keystroke rendering latency.
- Enforce serialized JSON response<=2097152UTF8bytes before sending. Cards are bounded by title128codepoints, preview16384UTF8bytes, basename255bytes and at most20entries; issueCounts uses fixed enum counters with no unbounded message array. Card labels/errors are inert text. Error message<=1024UTF8bytes with no note/query content. Oversized response is explicit IndexUnavailable, never silent recency prefilter or lost matches. Shared sc3 optional tags stay private/omitted until S010.
- Timing definitions: warm query duration is monotonic daemon-clock time from validated request admission to complete response ready, including queue wait, pinned read/scan/rank/count but excluding cold index build; end-to-end uses one renderer performance clock from final content-changing search-input event, including150msdebounce, until latest matching request's cards/count/status paint(two animation frames). No cross-process clock subtraction. Retain every sample/timeout and requestId/epoch/generation/corpus/source hash. Superseded requests are separately reported, not counted as fast final responses; failed/missing final outcomes block qualification. Report cold startup separately and exclude it only explicitly from warm metric.
- User-authorized S002 dependency maintenance after failed t14 qualification: permit changes only to existing native validation scheduling/cache lifecycle and open readiness, with full S001 safety and unchanged budgets. S001 retains ownership of rendering, synchronization, Undo/Redo, recovery and sc1. No new synchronization protocol, optimistic application, action guard relaxation, worker restart architecture or sibling feature. Before coding, revise the current plan and obtain human approval of LLD/plan; keep existing task/history records.
- An established immutable fully verified source base belongs to exactly one codec/executor epoch and exact base key(version:digest) AND source bytes. Ordinary supersession invalidates the obsolete job's publication rights and unaccepted candidate, but may retain that established base. A pending, partially checked or merely staged source never becomes a base. Every new candidate still receives complete configured validation, independent host/source grammar, intent/roundtrip/protected-span checks and exact-generation canonical authorization. No transfer between documents, codec/executor instances or epochs. A document-owned host executor may serve multiple panes of that same document using the same exact verified base; all candidate tickets, accepted handoffs and authorizations remain pane/session specific. External/canonical base mismatch, explicit invalidation/revocation, failed identity/confirmation, dead worker and disposal take the cold/fail-closed path. Accepted handoffs remain owned by their original exact ticket/identity until matching canonical confirmation or explicit revocation; supersession cannot publish an old candidate or adopt an unconfirmed base.
- Native open readiness is separate from mutation authority: wait for the requested exact URI/custom viewType and a live currently active initialized pane session after normal VSCode placement settles. Resolve the current exact candidate rather than permanently pinning an earlier transient pane. A stale hidden activeTextEditor is not by itself evidence that the active custom tab is another document; never select a merely visible/first same-URI pane. Retain existing15second deadline, disposal/failure rejection and retained-source fallback. Existing stricter Save/Undo/Redo/lock/Send/deletion action guards are unchanged. Add diagnostic snapshots of active tab URI/viewType, panel/session lifecycle and activeTextEditor URI without document text, then correct only a reproduced readiness condition; no retry or timeout increase that masks a failure.
- Performance diagnosis is fixture-only and must separate idle wait, recovery staging, configured worker, host worker, canonical apply and acknowledgement using local clocks and identity correlation. No cross-process timestamp subtraction. Preserve300msidle,150msmedian render,1500msordinaryp95/latest sustained/burst/resumed ack,explicit-action clocks,1MiBnote/2MiBmessage bounds and original no-load/load workloads. Proposed cache/readiness changes are unqualified until current floor/current native suites and full20cold/80warm timing cohorts pass; retain failures rather than select fastest attempts.

### 3.2 `createScratchPanels`

```typescript
createScratchPanels(deps: ScratchPanelsDeps & { list: ScratchpadListReadModel }): ScratchPanels
```

**Parameters:**
- `deps.list: ScratchpadListReadModel` — Injected daemon IPC adapter instead of store.listScratches for list render; store and native editor remain action owners.

**Returns:** `ScratchPanels` — Same openBrowse/openDocument/deleteDocument/refreshBrowse/dispose lifecycle, with persistent query/focus state and incremental data updates.

**Errors:**
- `ListUnavailable` when Capability, query or refresh failure renders error/retry with query preserved; do not display zero-results success.

**Preconditions:**
- Keep one list panel separate from the open note; cap every success render at20cards.
- Webview validates closed version1 search/open/delete envelopes, bounded requestId/query/id and ignores unknown fields.

**Postconditions:**
- Mount search/control shell once. Webview sends query after150ms trailing gap and immediately on clear; requestId+panel lifetime+query generation gate replies. Reconcile refresh reuses current query; stale responses cannot replace later search, clear, delete, disposed or recreated panel state.
- Accessible input labeled Search scratchpads, Escape clears, Enter opens only a focused card, Tab reaches separate Open and Delete controls. Cards display title, first3body lines,mtime and delete icon; blank, loading, no notes, no matches, degraded/error, deleting and cancelled-delete states are distinct. All title/body/query/error text is escaped or assigned via textContent under existing nonce CSP.
- Card body is one keyboard-operable open action; Delete is a sibling button with stopPropagation, never nested button. A delete click cannot open the card. Row is pending/disabled while native deleteDocument runs; remove only after 'deleted' and acknowledged reconcile, then refill from same query. Cancellation keeps row, query, focus and source; failure surfaces inline and permits retry. Do not add S007 archive/trash/confirmation semantics.
- No selection Send handler or note editor find/search changes; no automatic chat insert/submit. Changed browse UI uses message-based DOM updates so typing/caret is retained across refresh.
- Render ScratchpadListCard.titleDisplay and previewText as text; retain titleTruncated/previewTruncated indicators, three-visible-line clamp and exact ref for native open/delete. The semantic non-lossy sc3 row is not replaced by its bounded card presentation. Renderer input timestamp survives host/IPC round-trip for same-clock end-to-end measurement.

### 3.3 `createScratchHost`

```typescript
createScratchHost(deps: ScratchHostDeps & { list: ScratchpadListReadModel }): ScratchHost
```

**Parameters:**
- `deps.list: ScratchpadListReadModel` — Shared protocol1 daemon adapter for menu10 saved entries.

**Returns:** `ScratchHost` — Existing intents and explicit Send remain; menu maps bounded titleDisplay to existing compatible name field and ref.stableId to id, with mtime/size unchanged. Complete normalized semantic title remains private and searchable.

**Errors:**
- `ListUnavailable` when Menu retains New/Browse actions and shows error/retry instead of empty success.

**Preconditions:**
- Keep New/Browse actions always present. Set SCRATCH_MENU_LIMIT10; never use panel search for recent menu.

**Postconditions:**
- Use latest menu request/lifetime guard so earlier query success cannot overwrite newer failure or mutation refresh. Native create/save/delete refresh reconciles changed refs before querying menu and current browse. Existing bounded explicit composer Send and created-but-open-failed reporting remain unchanged.

### 3.4 `registerScratchEditor`

```typescript
registerScratchEditor(deps: ScratchNativeDeps): { openDocument(id: string): Promise<void>; deleteDocument(id: string): Promise<'deleted' | 'cancelled'>; accepts(uri: VSCode.Uri): Promise<boolean>; dispose(): Promise<void>; }
```

**Returns:** `Existing native editor service` — Consumed unchanged; index has no mutation authority.

**Preconditions:**
- Only guarded validated basename IDs from sc1 may reach existing native operations.

**Postconditions:**
- S002 delegates open and delete to S001. Keep pending/dirty/conflict/recovery cancellation, multi-pane freeze/close/rechecks and post-delete refresh. Refuse stale/missing/symlink targets at action time even if an old row existed; daemon generation is not authorization.

## 4. Data model changes

### 4.1 `ScratchpadListEntry` — new

sc3 derived saved-note read projection keyed by sc1(scope,stableId); additive response metadata distinguishes freshness/truncation. One saved source owns0..1row; one committed index generation exposes0..Nrows; deleting source invalidates only its derived row. Identity/lifecycle ownership remains S001/S007. sc3 optional tags reserved for S010 and omitted in S002. Separate ScratchpadListCard transport is explicitly bounded presentation; full semantic title/body projection remains non-lossy and complete for matching. Per-connection jobs own0..1active and0..1latest queued request; daemon owns worker pool and terminal/cancellation state, indexEpoch distinguishes restarts. No new note lifecycle ownership.

**Call sites:**
- `vscode-plugin/src/chat/scratch-host.ts`
- `vscode-plugin/src/panels/scratch-panels.ts`
- `vscode-plugin/src/extension.ts`

### 4.2 `ScratchpadRef` — invariant-change

No semantic change: retain insrc:scratchpads:home plus basename. Share type declaration through dependency-safe DTO module and preserve plugin re-export. No workspace/repo inference or new mapping persistence.

**Call sites:**
- `vscode-plugin/src/chat/scratch-identity.ts`
- `vscode-plugin/src/chat/scratch-store.ts`

### 4.3 `Private verified source base and candidate ownership` — invariant-change

An established immutable fully verified source base belongs to exactly one codec/executor epoch and exact base key(version:digest) AND source bytes. Ordinary supersession invalidates the obsolete job's publication rights and unaccepted candidate, but may retain that established base. A pending, partially checked or merely staged source never becomes a base. Every new candidate still receives complete configured validation, independent host/source grammar, intent/roundtrip/protected-span checks and exact-generation canonical authorization. No transfer between documents, codec/executor instances or epochs. A document-owned host executor may serve multiple panes of that same document using the same exact verified base; all candidate tickets, accepted handoffs and authorizations remain pane/session specific. External/canonical base mismatch, explicit invalidation/revocation, failed identity/confirmation, dead worker and disposal take the cold/fail-closed path. Accepted handoffs remain owned by their original exact ticket/identity until matching canonical confirmation or explicit revocation; supersession cannot publish an old candidate or adopt an unconfirmed base. Ownership is one executor->zero-or-one established base and zero-or-one candidate; jobs borrow a read-only exact base. Candidate invalidation and base invalidation remain separate internal lifecycle events, not a new public API or persisted schema.

**Call sites:**
- `vscode-plugin/src/panels/scratch-validation-client.ts`
- `vscode-plugin/src/panels/scratch-validation-engine.ts`

## 5. Diagrams

- [ER model](./er-model.html)
- [Sequence diagram](./sequence-diagram.html)
- [Component dependencies](./component-dependency.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc3` | implements | S002 owns daemon query/title/preview projection, its local lexical ranking and menu/list consumers. Keep public sc3 fields compatible and optional tags untouched; generation/status/count are additive query-envelope metadata. |
| `sc1` | consumes | Use unchanged home identity; never derive ownership from active workspace. Later S007 associations must preserve IDs and extend the index adapter through explicit migration; S002 builds no rename/archive identity layer. |

## 7. Error paths

**Error cases**

- **Older/unavailable daemon or protocol mismatch** (recoverable)
  - Detection: Capabilities RPC returns method-not-found, unsupported version or connection failure; runtime DTO parser rejects mismatched response.
  - Response: Show update/retry or disconnected state; keep New/native open functions available, do not silently disk-scan or render no matches. Reconnect restarts capabilities and current query with new lifetime.
  - User impact: Saved list search unavailable until daemon is compatible; note content remains intact.
- **Unreadable, unsafe, invalid UTF8 or oversized saved source** (recoverable)
  - Detection: No-follow descriptor identity checks, fatal UTF8 decode, supported-name/root checks, 1MiB+1bounded read and post-read fstat mismatch.
  - Response: Invalidate previous searchable text for that id and retain explicit unavailable inventory entry/count. Do not return stale text as fresh or claim exhaustive results. Retry changed source on reconcile; ENOENT removes row only after authoritative inventory/read result. Never truncate body to fit search.
  - User impact: List discloses excluded note and retry; source remains untouched and safe native open may be attempted only through revalidation.
- **DB write/full disk or corrupt/incompatible derived cache** (recoverable)
  - Detection: Store transaction/open/schema validation fails or committed row cannot decode.
  - Response: Do not advance index generation/freshness on failure; surface IndexUnavailable and stop fresh queries until derived state is repaired/rebuilt. Clear only the private derived namespace through its schema recovery path after recording diagnostic, never source .md/assets/recovery or unrelated LMDB tables. Startup cannot treat pre-crash rows as freshly reconciled.
  - User impact: Index unavailable with Retry; original files and editor drafts remain safe.
- **Watch loss/root replacement/event overflow or silent missed events** (recoverable)
  - Detection: Watcher error/close, root dev/ino change and periodic10second full inventory/stat comparisons.
  - Response: Invalidate freshness, reattach fixed-root watch, reconcile saved sources and removals. Use per-id mutation token before async read and recheck at publish. Refuse ready status if inventory failed; repeat periodic reconciliation regardless of event health.
  - User impact: External updates may take up to10seconds plus read time; degraded status is explicit rather than indefinitely stale results.
- **Search replies race query/clear/refresh/delete/disposal** (recoverable)
  - Detection: Response requestId,query revision,panel lifetime or index generation is older than current accepted request.
  - Response: Drop obsolete response without changing rows,input,caret,error or busy state. At most one active/one latest queued query per panel; cancel old server work. Dispose removes timers/listeners/worker requests; menu has its own lifetime guard.
  - User impact: Typing and clear remain stable; stale matches cannot reappear after a successful delete.
- **Query cancellation/deadline or degraded corpus** (recoverable)
  - Detection: Abort/deadline signal or inventory rows with failed ingestion.
  - Response: Timeout is an error, not an empty success; incomplete matches are labeled 'matches in available notes' with unavailable count, never exact whole-corpus result count. Preserve current query and clearly stale last results if shown. Query worker yields/cancels without blocking daemon IPC or editor.
  - User impact: Can retry; no false assertion that a missing result does not exist.
- **Native delete cancelled by pending/dirty/recovery/conflict or stale target** (recoverable)
  - Detection: Existing registerScratchEditor.deleteDocument returns cancelled or rejects guarded identity/path check.
  - Response: Keep row and input; show cancellation/error inline and restore focus to same control. Do not auto-save, discard recovery or invoke daemon unlink. On success await changed-ref reconcile; if that refresh fails, suppress the known-deleted row locally with a generation-scoped tombstone and show refresh error until authoritative query confirms deletion, rather than resurrecting it.
  - User impact: Unsaved drafts survive; deletion only succeeds under existing safe rules.
- **Untrusted query/text/id or malformed webview message** (recoverable)
  - Detection: Closed shape parser checks envelope/version/type/requestId/basename/query bytes and bounded counts before dispatch; renderer treats all response strings as text.
  - Response: Reject without evaluating regex/HTML/commands or reading caller paths. Log operation/id/error code without note/query text; no payload-body logging.
  - User impact: No note loss or execution; valid next input works.
- **Cancellation races completion or tries to address another IPC client's job** (recoverable)
  - Detection: Main-thread job map keys use trusted connection plus requestId; cancel/read-worker completion is checked against the job's current terminal state. Worker cancellation acknowledgement has500msdeadline.
  - Response: Only same-connection active/queued job can be cancelled; completed/unknown cancel returns cancelled=false. First terminal outcome wins; no late query success after cancellation. Release worker reader/iterator, discard cancelled result, recreate only unresponsive read worker. Queue bound32and2executors returns Busy rather than unbounded work.
  - User impact: Latest search remains authoritative and other clients' jobs remain isolated.
- **A cancelled candidate finishes after supersession or an external base change** (recoverable)
  - Detection: Worker epoch/request id and verifier publication revisions differ, or exact base key AND source bytes no longer match; host preparation/authorization also checks pane/session/sequence/base.
  - Response: Discard obsolete result and candidate publication rights. Preserve only an already fully verified base for ordinary supersession on the same epoch/exact base; explicit revocation/base mismatch/failure clears it. Never acknowledge or apply stale bytes.
  - User impact: Newest raw draft remains recoverable and gets its own valid pass; no old edit can overwrite it.
- **Native reopen readiness times out despite a renderer initialization report** (recoverable)
  - Detection: At the existing15second deadline capture requested URI/custom viewType, active tab and pane session/initialized/disposed states plus activeTextEditor URI; initialization of an unrelated or transient pane does not satisfy readiness.
  - Response: Reject open and retain original source/fallback. Diagnose and correct only readiness selection for the exact current custom pane; do not increase timeout or relax any mutation action authority guard.
  - User impact: Visible retained-file error and safe text fallback remain available; no content loss or unsolicited save.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Empty or whitespace query; no notes; fewer than20notes | Whitespace query equals recency mode; no-notes CTA differs from no matches. Return all available entries up to20 and exact count only when corpus is ready. |
| 100matching notes, oldest note is sole title match; mtime ties and duplicate titles | Search entire scope before limit, title tier comes first even when older than newest20; deterministic mtime/id tie break and identity-addressed actions avoid title ambiguity. |
| CRLF/BOM, Unicode title, Setext H1, H1-like text in leading fenced code, no heading, blank body lines, long preview lines | Title rule only recognizes leading top-level H1; fences stay body. Preserve Unicode heading text without slug loss; filename fallback disclosed for headingless notes. Preview first3physical body lines includes interior blank lines; explicit presentation clipping does not change search. |
| Literal punctuation, accents, composed/decomposed Unicode, search beyond8192characters and near1MiB end | Apply declared NFKC+lowercase and literal all-term substring semantics; no regex/HTML parsing and no hidden snippet truncation. Validate each supported full body. |
| Dirty or pending editor differs from saved file, undo without save, cancelled save | List/search show saved projection only and label that scope; no draft export or full-document validation on query typing. Open note retains live S001 document. Successful native save triggers reconcile. |
| Cold daemon, interrupted initial crawl, source rename/replacement, concurrent windows, nonexistent root | Indexing/degraded explicit until full reconciliation; missing root yields ready empty without creating/enrolling it. Legacy filename rename means remove/add under current sc1, with stable rename mapping deferred to S007. Other windows retain normal VSCode external change/delete semantics; do not claim distributed deletion locks. |
| Mouse/keyboard Delete on card, repeated delete, clear during delete, panel reopened | Delete never bubbles into open, duplicate job shares pending state, cancellation preserves source and query. Success refresh targets current query; panel lifetime/request guards reject late old callbacks. |
| Displayed title longer than128Unicode characters; a preview paragraph that exceeds three visible lines | Display first127title characters plus one ellipsis; show a three-line preview per record. Preserve full saved title/body and search every supported saved byte; there is no512-character-per-line cutoff. |
| 1MiB title or one extremely long preview line, astral Unicode near128title limit, control characters expanding JSON, daemon restart with old generation number | Complete semantic title/body stays indexed. Bounded card title128codepoints including ellipsis and preview16KiBprefix/3visible lines, with exact truncation flags and2MiBserialized response cap. No source write and no loss of full-text matching. indexEpoch plus request lifetime rejects old restart-era responses. |
| Typing resumes during a full validation pass on an unchanged fully verified canonical base | An established immutable fully verified source base belongs to exactly one codec/executor epoch and exact base key(version:digest) AND source bytes. Ordinary supersession invalidates the obsolete job's publication rights and unaccepted candidate, but may retain that established base. A pending, partially checked or merely staged source never becomes a base. Every new candidate still receives complete configured validation, independent host/source grammar, intent/roundtrip/protected-span checks and exact-generation canonical authorization. No transfer between documents, codec/executor instances or epochs. A document-owned host executor may serve multiple panes of that same document using the same exact verified base; all candidate tickets, accepted handoffs and authorizations remain pane/session specific. External/canonical base mismatch, explicit invalidation/revocation, failed identity/confirmation, dead worker and disposal take the cold/fail-closed path. Accepted handoffs remain owned by their original exact ticket/identity until matching canonical confirmation or explicit revocation; supersession cannot publish an old candidate or adopt an unconfirmed base. |
| Split/moved custom panes while native tab placement settles, or a hidden stale text editor remains reported | Native open readiness is separate from mutation authority: wait for the requested exact URI/custom viewType and a live currently active initialized pane session after normal VSCode placement settles. Resolve the current exact candidate rather than permanently pinning an earlier transient pane. A stale hidden activeTextEditor is not by itself evidence that the active custom tab is another document; never select a merely visible/first same-URI pane. Retain existing15second deadline, disposal/failure rejection and retained-source fallback. Existing stricter Save/Undo/Redo/lock/Send/deletion action guards are unchanged. Add diagnostic snapshots of active tab URI/viewType, panel/session lifecycle and activeTextEditor URI without document text, then correct only a reproduced readiness condition; no retry or timeout increase that masks a failure. |

**Invariants to preserve**

- sc1 home-scope basename identity and guarded no-follow store operations; no repo enrollment or active workspace identity inference. Context symbol/data-model bundles plus source validation. [[c1]]
- Use S001 native open/delete and keep dirty/pending/conflict/recovery refusal, exact tab close and post-async rechecks. Context usage/example and completed S001 evidence. [[c3]]
- Preserve explicit click-only capped composer insertion, local CSP assets, native document save/undo and300ms editor validation gap; list search introduces no note editing or automatic context. Context usage and test bundles. [[c5]]
- No client DB opens, no cloud REST/LLM use, no default general-search exposure of home notes; daemon projection is derived and private. Approved HLD slice and context search bundle. [[c4]]
- Source inspection and the native validation reuse analyze bundle identify existing300mslatest-only scheduling and independent configured/host validation. Keep exact epochs/identities, canonical confirmation, accepted handoff ownership, complete candidate checks, recovery and captured action barriers. Scoped exception is maintenance only; no source or proof-protocol redesign. [[c5]]

## 8. Test strategy

**Test framework:** `node:test + node:assert/strict in *.test.ts, TypeScript via repository canonical npm test coordinator on Node22.22.1; existing injected store/host/panel fakes, Playwright production-bundle webview tests and real VSCode extension-host/CDP native fixtures. Backend tests use isolated private LMDB stores; never live graph data.`

**Test levels**

- **unit** — Deterministic projection/query/race correctness and no unsafe actions.
  - Subjects: `Menu returns10saved recents with New/Browse actions and stale-response protection`, `List caps20cards with exact first3body lines and safe per-row delete`, `Whole-corpus literal title-first search counts ranks clears and rejects stale replies`, `Heading/title fallback, CRLF/BOM, fenced first block, Unicode normalization, physical empty preview lines and complete match near1MiB end`, `Closed IPC/webview shapes, query/request caps, unsafe root/filename/type/symlink/TOCTOU and fatal UTF8 refusal`, `Query lifecycle fake clocks:150msdebounce, immediate clear, cancellation, stale/lifetime response rejection, retain focus/input through refresh`, `Displayed title boundary127/128/129Unicode characters, including ellipsis in the128limit; emoji/codepoint safety; three visible preview lines per record, without per-line character truncation or changed saved/search bytes.`, `Main-thread job lifecycle race matrix: cancel-before-run, cancel-during-scan, result-before-cancel, duplicate terminal, disconnect, request-id reuse refusal, other-client cancel, worker nonresponse/recreation,2active/32queuedbounds; all pinned readers closed.`, `Verified-base reuse survives ordinary supersession only for exact source bytes key codec and worker epoch; stale in-flight completion cannot publish a base or candidate; explicit revocation external change failure and disposal invalidate; accepted handoff cannot be stolen or silently replaced`
  - Fixtures: `Extend existing scratch store/host/panel fakes rather than replacing native editor safety logic`, `Inject clock, directory watcher, guarded FS and abortable query adapter; mutation tokens and disk-full fault points`
- **contract** — Wire/version/sc1/sc3 compatibility and isolation.
  - Subjects: `Protocol1capabilities/query/reconcile golden DTO parsing; missing methods/old daemon/malformed response show unavailable, never empty success`, `Same(homeScope,id)across new/menu/list/native routes and future optional tags ignored; no active workspace leakage`, `No default search.query/entity/repo indexing/LLM calls for home projection; no frontend LMDB/Lance opens`, `Response row/string/count bounds; counts are exhaustive only when complete and status ready`, `Closed method-specific capability/query/reconcile/cancel/result/error schemas; per-connection cancellation authorization, epoch/generation validation, count invariants and2MiBserialized response bound; no raw full title/body leaked through card transport.`
  - Fixtures: `Daemon RPC in-memory transport or temporary socket fixture with isolated home/store`, `Old/new daemon capability fixtures and malicious note/query text`
- **integration** — Real private LMDB and saved-source reconciliation with production assets.
  - Subjects: `Daemon private projection reconciles crash missed events unsafe reads and DB failures`, `Menu returns10saved recents with New/Browse actions and stale-response protection`, `List caps20cards with exact first3body lines and safe per-row delete`, `Whole-corpus literal title-first search counts ranks clears and rejects stale replies`, `Card and keyboard open use S001 native editor; Delete never opens`, `Initial watch-before-crawl, restart, atomic replace/in-place edit/same-mtime ctime change, deletion during read, root watch loss and periodic convergence`, `DB transaction failure/crash before generation publish leaves no fresh claim; derived schema rebuild never alters original bytes or unrelated tables`, `Production browser list UI uses textContent/escaping and stable shell; XSS/command/regex-looking source is inert; Delete cancellation and refresh errors preserve rows/query`, `Worst-case1MiBheading/preview/control-character notes still searchable by omitted display suffix;128Unicode-codepoint titles and16KiBpreviewprefix produce explicit flags and a <=2MiBJSON page, with three visible preview lines.`, `Native open readiness tracks only the exact current initialized custom pane through split move and hidden-text-editor states while Save Undo Redo Send lock deletion and captured-generation guards remain unchanged`
  - Fixtures: `Temporary .md corpus with deterministic hashes/timestamps, fake failed reads/writes and filesystem atomic replacement`, `Private LMDB in coordinator-owned temp root; stop all watchers/read transactions/workers and assert cleanup`, `Production bundled browse/chat HTML loaded in browser, not source-string assertions alone`
- **live** — Requalify changed native integration on supported-floor and current VSCode.
  - Subjects: `Real VSCode list/menu/open/delete preserves dirty pending recovered drafts and selection Send`, `Real daemon integration: create note =>menu/list title/preview; native save=>reconcile; saved-only search while editor dirty; external change=>reconciliation; clear query during refresh; clickcard=>same real TextDocument`, `Attempt per-row delete with pending validation, failed recovery, dirty source and recovered draft: cancellation retains bytes/draft and accessible feedback. Clean deletion closes all exact tabs, removes note and refills current query without resurrected stale row`, `Remembered lock, image authoring, explicit selection Send and local textbox Undo/Redo/Ctrl+S remain intact`
  - Fixtures: `Extend existing native authoring/lifecycle fixture with real temporary daemon index+saved corpus, Linux private display and explicit clipboard fixture`, `Required VSCode1.141.0supported floor and recorded current version; platform limits disclosed. No silent live skip counts as proof`
- **smoke** — Measured corpus/index latency and packaged availability.
  - Subjects: `Warm full-corpus query and end-to-end list latency meet proposed S002 budgets without typing regression`, `1000saved notes/64MiB aggregate including nonrecent matches plus20full1MiB notes: warm query p95<=1000ms and last-keystroke-to-visible-results p95<=1500ms;20cold+80warm query samples with all timeouts/errors retained`, `Exercise20full-bound notes and400ms-interval saved-source updates while browse query load runs; compare S001 typing qualification on same hardware, retaining150msmedian render and1500msack budgets rather than treating index p95 as keystroke latency`, `Cold startup progress, version negotiation, packaged DTO/worker assets and watch disposal; no remote assets or note normalization`, `For80warm final queries use nearest-rank p95(sorted index ceil(0.95*N)-1). Fixed mix:20no-match,20single-term,20multi-term,10broad/high-match,10Unicode/punctuation. Separate20cold measurements. Warm query clock includes admission/queue/scan/count/response-ready; renderer end-to-end clock includes150msdebounce from final input through latest-result paint. Retain all timeout/missing/error outcomes, which block qualification; never drop cold/slow/superseded evidence or count superseded work as fast final queries.`, `Fresh floor/current native and full-bound20cold80warm search/load typing qualification after native scheduling maintenance retains all failures exact hashes full source bounds and1500msack limits`
  - Fixtures: `Recorded reference hardware, corpus hashes, daemon build/source hashes, fixed100query set and high-resolution request/render clocks`, `Cold startup time measured and reported separately; ready/error accuracy never replaced by a guessed warm latency`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Menu returns10saved recents with New/Browse actions and stale-response protection`, `Real create/save/delete refresh with protocol1menu query; New/Browse remain on failure` |
| `ac2` | `List caps20cards with exact first3body lines and safe per-row delete`, `Real VSCode list/menu/open/delete preserves dirty pending recovered drafts and selection Send`, `Native delete cancellation/failure/success and20card refill with retained query/focus` |
| `ac3` | `Whole-corpus literal title-first search counts ranks clears and rejects stale replies`, `Daemon private projection reconciles crash missed events unsafe reads and DB failures`, `Warm full-corpus query and end-to-end list latency meet proposed S002 budgets without typing regression`, `Nonrecent title match beyond initial20, body match beyond8192chars, degraded-count disclosure and immediate clear`, `Verified-base reuse survives ordinary supersession only for exact source bytes key codec and worker epoch; stale in-flight completion cannot publish a base or candidate; explicit revocation external change failure and disposal invalidate; accepted handoff cannot be stolen or silently replaced`, `Fresh floor/current native and full-bound20cold80warm search/load typing qualification after native scheduling maintenance retains all failures exact hashes full source bounds and1500msack limits` |
| `ac4` | `Card and keyboard open use S001 native editor; Delete never opens`, `Real VSCode list/menu/open/delete preserves dirty pending recovered drafts and selection Send`, `Actual card/keyboard opens existing Milkdown/TextDocument; stale/missing ids revalidate`, `Native open readiness tracks only the exact current initialized custom pane through split move and hidden-text-editor states while Save Undo Redo Send lock deletion and captured-generation guards remain unchanged`, `Fresh floor/current native and full-bound20cold80warm search/load typing qualification after native scheduling maintenance retains all failures exact hashes full source bounds and1500msack limits` |

## 9. Migration

**State before:** Historical pre-S002 baseline: context symbol/data-model/usage/text bundles verified metadata-only extension listScratches, five-recents menu and unlimited browse table. S001 owns real native TextDocument and safe open/delete, sc1 home/basename identity, guarded store and shared refresh. At that baseline no sc3 private daemon projection existed; source fallback corrected stale analyzer profile exports. Current built S002 has t1-t13 validated and t14 halted with raw concurrent typing failure in qualification/PERFORMANCE-BLOCKED.json. The native-validation reuse analyze bundle locates existing idle scheduler/workers/native service; no implementation of this proposed maintenance is yet qualified.

**State after:** Daemon protocol1private derived LMDB projection provides saved-title/preview/lexical queries; extension menu10 and persistent-search list20 consume it while S001 actions and original Markdown remain authoritative. S007 persisted lifecycle metadata is absent and optional S010tags remain unimplemented. Protocol1 now concretely separates full semantic sc3 projection from bounded list-card transport, with daemon-main-thread cancellation authority and worker acknowledgement. Human acceptance uses1000mswarm-query p95 and1500mslast-keystroke-to-visible p95, including debounce; original250/500ms proposals are superseded and not claimed measured. Narrow dependency maintenance retains fully verified exact-base caches on ordinary supersession and exact native open readiness only after diagnosis, with unchanged public contracts, accepted safety invariants and budgets. Completion requires fresh both-host native/performance and final packaging evidence.

**Zero downtime:** no — **Data rewrite:** no

**Steps**

1. Present and approve revised S002 LLD, then revise and approve its existing plan with explicit bounded native-maintenance work and dependency ordering before rerunning t13/t14/t15. Preserve historical task ids/results; do not silently mark completed tasks current for changed runtime. — ↩ rollbackable
2. Introduce shared DTO module and additive private daemon named databases within existing verified store ownership/lifecycle; preserve plugin sc1 re-export and existing identity values. Derived schema has explicit version, health and rebuild path. Qualify named-DB capacity/compaction/backup and worker closure with isolated stores before rollout. — ↩ rollbackable
3. Add protocol1capabilities/query/reconcile handlers and fixed-root watcher/read-model. Backfill disposable derived rows from complete supported saved files under guarded reads; ready only after authoritative inventory plus queued changes. No note/assets/recovery rewrite and no home repo registration. — ↩ rollbackable
4. Wire a capability-negotiating extension adapter; switch menu and browse reads together to sc3, with10/20caps and unchanged native mutations. New UI paired with old daemon shows update/retry rather than silently stale/no results. Preserve all six scratch intents and native command/editor identity. — ↩ rollbackable
5. Qualify unit/contract/integration/browser plus both native versions and measured query/typing budgets, then human approval. Roll back client package to prior client and stop/revert daemon handlers if necessary; leave original notes untouched. Private derived namespace is safe to discard/rebuild through daemon maintenance only; do not downgrade/clear unrelated LMDB data. — ↩ rollbackable
6. If native cache/readiness maintenance fails qualification, retain raw outcomes, halt completion and roll back that scoped source change without modifying notes or unrelated derived namespaces. Restarted workers begin cold; no verified base or ticket migrates across versions/epochs. — ↩ rollbackable

**Backward compat:** New IPC methods are additive and versioned; older clients keep existing native/store behavior. New clients require protocol1for index-backed menu/list and visibly report missing support. Existing ScratchEntry wire shape for chat can be retained by mapping sc3 ref/title/mtime/size; semantic caps10/20are intended changes. sc1 home/basename IDs, native editor viewType, source paths/content, six intents, explicit capped Send, real save/undo and deletion protections stay compatible. No live rolling-upgrade guarantee: extension reload/daemon restart may interrupt list availability, with retry and untouched source. Native maintenance changes no public bridge/IPC/sc1/sc3 identity or persistent schema. Caches remain private ephemeral executor-owned values; rollback clears them by normal executor disposal, never rewrites source.

## 10. Alternatives considered

### 10.1 a1: Exact document-owned verified-base reuse and native readiness maintenance — **CHOSEN**

Keep current list/validation protocols and narrow dependency maintenance.

Retain existing persistent private LMDB projection, complete saved matching, sc1/sc3 and native editor architecture. Clarify that one document-owned host executor can serve multiple panes but exact verified-base reuse never crosses documents/executors/epochs. Ordinary supersession invalidates stale job/candidate publication rights, preserving only established exact bases. Candidate handoffs remain pane-specific. Diagnose and correct exact open readiness without relaxing action authority; fully requalify unchanged budgets.

### 10.2 a2: Replace worker lifecycle on supersession

Restart workers to preempt obsolete validation.

Keep sc1/sc3 but restart private validation workers on supersession, cold-checking bases and protecting accepted handoffs across replacement. This would require broader execution/epoch maintenance and full native qualification.

**Rejected because:** Worker startup and cold checks may worsen latency and replacement complicates accepted handoff/epoch ownership. Existing bounded scheduler and exact verified-base reuse is the smaller maintenance path.

## 11. UX

- [UX mock](./ux-mock.html)

## 12. References

- **[[c1]]** `code` `vscode-plugin/src/chat/scratch-store.ts`
- **[[c2]]** `code` `vscode-plugin/src/chat/protocol.ts`
- **[[c3]]** `code` `vscode-plugin/src/panels/scratch-editor-native.ts`
- **[[c4]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md`
- **[[c5]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/TESTS.md`
- **[[c6]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/BUILD.md`
- **[[c7]]** `code` `vscode-plugin/src/panels/scratch-panels.ts`
- **[[c8]]** `code` `vscode-plugin/src/chat/scratch-host.ts`
- **[[c9]]** `code` `vscode-plugin/src/extension.ts`
- **[[c10]]** `code` `vscode-plugin/src/chat/scratch-identity.ts`
- **[[c11]]** `code` `src/db/graph/store.ts`
- **[[c40]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md`
- **[[c41]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md`
- **[[c42]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md`
- **[[c12]]** `stakeholder` `User decision in this session: title128characters including ellipsis; preview3lines per record.` — "title: limit to 128 char with ellipsis. preview lines: 3 lines per record"
- **[[c13]]** `stakeholder` `User accepts warm cached-text search-query p95<=1000ms after explanation of complete cached-title/body scanning.` — "ok, given this a p95 of upto 1sec is fine"
- **[[c14]]** `stakeholder` `User explicitly answers yes to1.5second p95 from last keystroke to visible results, including debounce/query/IPC/rendering.` — "yes"
- **[[c15]]** `stakeholder` `User instruction in this session: that's fine. go ahead` — "Consent to revise S002 scope for native validation scheduling with unchanged1500mslimit, after reported t14 failure."
- **[[c16]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/PERFORMANCE-BLOCKED.json`
- **[[c17]]** `code` `vscode-plugin/src/panels/scratch-markdown.ts`
- **[[c18]]** `code` `vscode-plugin/src/panels/scratch-validation-client.ts`
- **[[c19]]** `code` `vscode-plugin/src/panels/scratch-validation-engine.ts`
- **[[c20]]** `code` `vscode-plugin/src/panels/scratch-idle-validation.ts`

## Citations

- **[[c1]]** `code` `vscode-plugin/src/chat/scratch-store.ts`
- **[[c2]]** `code` `vscode-plugin/src/chat/protocol.ts`
- **[[c3]]** `code` `vscode-plugin/src/panels/scratch-editor-native.ts`
- **[[c4]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md`
- **[[c5]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/TESTS.md`
- **[[c6]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/BUILD.md`
- **[[c7]]** `code` `vscode-plugin/src/panels/scratch-panels.ts`
- **[[c8]]** `code` `vscode-plugin/src/chat/scratch-host.ts`
- **[[c9]]** `code` `vscode-plugin/src/extension.ts`
- **[[c10]]** `code` `vscode-plugin/src/chat/scratch-identity.ts`
- **[[c11]]** `code` `src/db/graph/store.ts`
- **[[c40]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md`
- **[[c41]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md`
- **[[c42]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md`
- **[[c12]]** `stakeholder` `User decision in this session: title128characters including ellipsis; preview3lines per record.` — "title: limit to 128 char with ellipsis. preview lines: 3 lines per record"
- **[[c13]]** `stakeholder` `User accepts warm cached-text search-query p95<=1000ms after explanation of complete cached-title/body scanning.` — "ok, given this a p95 of upto 1sec is fine"
- **[[c14]]** `stakeholder` `User explicitly answers yes to1.5second p95 from last keystroke to visible results, including debounce/query/IPC/rendering.` — "yes"
- **[[c15]]** `stakeholder` `User instruction in this session: that's fine. go ahead` — "Consent to revise S002 scope for native validation scheduling with unchanged1500mslimit, after reported t14 failure."
- **[[c16]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/PERFORMANCE-BLOCKED.json`
- **[[c17]]** `code` `vscode-plugin/src/panels/scratch-markdown.ts`
- **[[c18]]** `code` `vscode-plugin/src/panels/scratch-validation-client.ts`
- **[[c19]]** `code` `vscode-plugin/src/panels/scratch-validation-engine.ts`
- **[[c20]]** `code` `vscode-plugin/src/panels/scratch-idle-validation.ts`
