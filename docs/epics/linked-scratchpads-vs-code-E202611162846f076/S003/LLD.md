<!-- insrc:artifact LLD-2846f076fd5f785f-s3 -->

# LLD: STORY-2846f076fd5f785f-s3 — Find in note (in-pad search)

## Summary

**Epic:** `linked-scratchpads-vs-code`
**HLD base run:** `wf-1796052607854-u9l65y`
**HLD effective hash:** `1fae0a716ee6...`
**Tracker:** [insors-ai/insrc#420](https://github.com/insors-ai/insrc/issues/420)

Find in note keeps its live-text matching, full counts, highlighting and folded-code navigation in the existing scratchpad pane. This revision consolidates the four reproduced interaction repairs: revoked reveal must stay revoked, caption occurrences must survive unrelated edits, IME must block pointer navigation, and workspace search shortcuts must remain available. It also corrects measurement and package-verification gaps before selecting an evidence-backed latency change; existing source/proof/native owners and all size and timing limits stay intact. The earlier floor latency failure remains blocking and the pending unconditional frame-wake proposal is superseded. [[c60]]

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

**Stories covered:** `s1`, `s2`

Epic impact: S001 BUILD69 completes24tasks/42namedtests and owns canonical TextDocument/sc1, configured Markdown fidelity, exact-version source/proof authorization, renderer/native independent validation,300ms typing-gap scheduling, native actions/conflict/delete and durable copyable recovery, explicit click-only bounded Send. Retain9958e07ab shared configured default-text repair and existing renderer retirement/accepted-pin control corrections; no new source/proof/host authority change. S002 BUILD47 completes16tasks/36namedtests and owns saved-only indexing/read-model,10menu/20list/3linepreview/title caps, guarded deletion, nonblocking menu delivery and final1MiB creation bound; Find neither indexes nor mutates saved lists. S003tasks1-9 remainpassed, task10BUILD20failed and task11notadmitted. Full review found four concrete Find interaction bugs in private controller/bar/pane/reveal seams, not a reason to replace shared editor/validation owners. Current1.148 diagnostic native3suites/133Find/40typing and71existingtests pass; original floor952/989ms remains unresolved. Completed analyzer probes and direct call sites/reproductions are preserved; all23 reviewed code hashes still match. Graph CALLS coverage was incomplete, so callers are supplemented by scoped grep, not inferred absent. HLD7 remains adequate for private Find work; changing shared native/proof/daemon boundaries is outside this revision.

**Sources:**
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/BUILD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/TESTS.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/LLD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/BUILD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/TESTS.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/LLD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/comprehensive-review/review.txt
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/comprehensive-review/index.json
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/comprehensive-review/graph.json

## 2. HLD context

> See **HLD-2846f076fd5f785f** § 2. Framework summary

**Rollout phase:** Phase B2 — List, find, dated entries, lifecycle

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Milkdown + Crepe hosted in one VS Code CustomTextEditorProvider pane is private to s1. It owns rendering/editing, per-pane lock/pencil controls, explicit selection Send popup, versioned transaction/document synchronization, local asset packaging and TextDocument lifecycle integration. It preserves the .md file and sc1 identity, replaces the old textarea/save protocol atomically and retains browse/new/delete/send/list-refresh behavior. Locked mode keeps selection and Send available; a custom tooltip may be needed because default formatting toolbars can hide when read-only. No s8 attachments, s7 metadata persistence, backlinks or search ranking are implemented here. Scheduling compatibility repair: S003's existing open task10 may repair obsolete, unaccepted configured-renderer validation scheduling in the reused S001 pane modules. This is not an ownership transfer: S001 retains sc1, rendering/editing, the validator proof lifecycle and all native TextDocument/recovery/action authority; the independent native host verifier and its document-owned executor are unchanged. The detailed S003 LLD must specify safe retirement, readiness, epoch fencing, accepted-handoff protection and failure handling before implementation. No shared contract, public IPC, storage representation or additional feature surface is introduced. [[c44]] [[c45]] Under this revision, still-open S003 task10 may also repair the shared configured serializer for the confirmed ordinary text-edge whitespace loss: represent otherwise discarded spaces with standard Markdown character references so accepted drafts reparse to the exact intended text and marks. S001 retains codec ownership. Use one shared configuration for live editor and configured worker; keep fixed engine/client class/host source verifier, exact intent equality and source-span checks intact. Do not trim intent or silently relocate marks, patch vendor internals, rewrite notes on open or alter source/protocol/storage/schema/identity contracts. No blanket normalization or entity substitution inside code, destinations or raw protected syntax. Unsupported shapes stay refused with original and copyable draft retained. Any encoded expansion is subject to the existing final1MiB note/2MiB message bounds, with no truncation or bound waiver. Detailed LLD must define precise coverage, escaping, mark/Unicode/CRLF/code/caption and hostile-input parity checks; prototype success is not build qualification. [[c49]] [[c50]] [[c51]] — owns `sc1`
- `s2`: The chat-menu cap-10 rendering, the list panel's cap-20/3-line-preview/delete UI, and the relevance-ranking algorithm itself (title-first, tie-break via sc1's stableId) are private to s2; sc3 exposes only the read-model shape (title/preview/mtime), not the ranking logic. — owns `sc3`
- `s4`: The entry-boundary/timestamp Markdown convention, day-grouping, and the Undated bucket are private to how one note's content renders; no story downstream of s4 in the Epic's dependency graph consumes dated-entry structure, so it is not exposed as a shared contract.
- `s5`: The link-target picker UI and the qualified-target Markdown syntax (percent-encoded target segments, versioned, per the HLD's resolved open question) are private to s5; sc2 exposes only the resolved-reference and backlink-query shape s6 consumes, not the authoring UI or syntax. — owns `sc2`
- `s6`: The backlink view's grouping-by-source-note rendering, on the pad and on file/symbol surfaces, is private UI; no story is downstream of s6 in the Epic's graph, so it exposes no further contract.
- `s7`: The archive/restore state machine, the permanent-delete confirmation flow, and the decision of where stable ID/repo-association/archive-state are actually persisted are private to s7; it extends sc1's bare ScratchpadRef with lifecycle state but does not re-expose that lifecycle representation as a further contract, since s8/s9/s10 only need sc1's identity.
- `s8`: The attach-to-turn picker UI, the removable-preview rendering, and revision-pinning for a queued turn are private to s8; it consumes sc1 to cite the note and exposes no further contract, since only s9 depends on s8 and s9's own need (provenance link) is satisfied by sc1 directly.
- `s9`: The promote-to-draft action's brainstorm/ISSUE routing and idempotent-retry handling are private to s9; no story is downstream of s9 in the Epic's graph.
- `s10`: The tag-filter UI and starter-template catalog are private to s10; it extends sc3's list read-model with the tags field but no story is downstream of s10 in the Epic's graph.

## 3. Contract details

**Surface level:** internal

### 3.1 `ScratchEditorPane`

```typescript
new ScratchEditorPane(root: HTMLElement, options: ScratchPaneOptions)
```

**Parameters:**
- `root: HTMLElement` — Existing owning pane root; contains original controls, proposed Find affordance and bar, and the same editor.
- `options: ScratchPaneOptions` — Existing paneSessionId/post contract remains unchanged. Find never uses post; worker identity is separate from host draft/admission identity.

**Returns:** `ScratchEditorPane` — Existing receive/dispose lifecycle with pane-private proposed find controller and a PM plugin/CodeMirror presentation extension registered before create(). No new public API or host message.

**Errors:**
- `FindUnavailable` when Editor not initialized, failed/disposed, projection/worker refuses, stale generation or owned code-node reveal cannot be confirmed; show local actionable status, never 'No matches'.

**Preconditions:**
- Existing S001 initialization and source admission remain authoritative; document size remains1MiB and host messages2MiB.
- Initial proposed search scope is rendered document text including code. This is the stated drafting assumption pending user preference, not a claim that source-only URLs/formatting are visible.
- Only public installed Milkdown/ProseMirror/CodeMirror APIs; no direct DB, file read, saved-index request, arbitrary command or admission-validator reuse.
- This whole-Story contract retains the implemented approved LLD4 baseline, including9958e07ab serializer and earlier retirement/control/Searching repairs. Newly proposed deltas are only the consolidated Find behaviors, scoped evidence-led timing work and tests specified in this revision. HLD7/shared authority unchanged. [[c60]]

**Postconditions:**
- Ctrl/Cmd+F from the note body, inner CodeMirror or find bar opens/focuses query; a toolbar Find button provides a pointer/accessibility path. Reopen retains only this pane's last query until disposal; reload clears it. Do not seed automatically from note selection or send it anywhere.
- Find's local shortcut handling runs before the existing form-control early return, but only claims its own targets. Existing Save barrier and native form Undo/Redo remain intact. Enter/Shift+Enter in query navigate next/previous; buttons do not take editor selection. Ignore navigation and query publication during IME composition; compositionend schedules search. Escape closes an open bar, clears decorations and returns focus to its still-live invoking PM/CodeMirror surface; Escape used by IME is not intercepted. Other native picker/retained-draft textboxes keep their own keyboard handling.
- Opening Find hides the selection-Send popup and invalidates its unsubmitted capture; it does not cancel an already submitted explicit Send. While Find owns focus, programmatic highlight/reveal must not expose Send. Only a later genuine note selection restores normal S001 behavior. No find operation calls flusher, stages a draft, serializes Markdown, applies WorkspaceEdit, changes lock, selection or undo history.
- Count and navigation remain bound to the current exact PM Doc. On docChanged immediately invalidate navigation/presentation identity and disable controls; retain prior painted window/count only as visibly searching, never as current results. Map prior anchor when possible and schedule current scan without automatic reveal. New source pointer/focus cancels pending code reveal; explicit query/navigation restores deliberate reveal. Metadata/selection-only transactions do not rescan. Closing/disposal invalidates pending results and releases worker/highlight/DOM listeners.
- API signatures and host bridge remain unchanged. Planned implementation modules are explicitly proposed: vscode-plugin/src/panels/scratch-find.ts (model/projection/client), vscode-plugin/src/panels/scratch-find-view.ts (PM/CM presentation), vscode-plugin/src/panels/scratch-find-worker.ts (fixed literal scan). Existing vscode-plugin/src/panels/scratch-editor-webview.ts owns integration; existing CSS/HTML/esbuild packaging carries local assets only.
- Owned shortcut is exactly Ctrl+F or Cmd+F with one primary modifier and neither Alt nor Shift; leave Ctrl/Cmd+Shift+F, combined/unowned modifier variants and unrelated fields to the workbench. Preserve locked/editable prose, CodeMirror and Find-query entry paths, existing IME/Escape and native field history/Save barriers. No note selection seeds a query or Send. [[c65]]
- Readonly/lock synchronization may reapply a current presentation for paint, but cannot recreate consumed/cancelled live reveal authority. Wire a separate current reveal-permission predicate from the FindSession through FindView to Code reveal. Source pointer/focus and initiating wheel/touch-scroll or source-scroll keyboard intent revoke pending reveal and abort the owning loop; do not revoke merely on a scroll event, because Find itself scrolls. New listeners are passive where applicable, disposed exactly, and do not change Send suppression/selection rules. [[c61]] [[c62]] [[c63]] [[c65]]
- No new host/daemon IPC, public configuration, native action, persisted entity or cross-story authority. Changes in the existing pane are Find-specific wiring/shortcut/listener fixes only; fixed source/proof/native/recovery and S002 list/index/store behavior remain unchanged. [[c60]]

### 3.2 `createScratchBrowserValidator`

```typescript
createScratchBrowserValidator(trustedBundle: string): ScratchValidator
```

**Parameters:**
- `trustedBundle: string` — Existing host-supplied fixed packaged worker bytes only; never note text, URL, arbitrary code or dynamic module input.

**Returns:** `ScratchValidator` — Proposed internal structural interface exposing exactly ready, available, run, discardCandidate, acceptCandidate, confirmCandidate, invalidateBase and dispose with current signatures. Both fixed ScratchValidationClient and renderer-only facade satisfy it. Initial eager ready remains initialization-only; every run waits its actual owned child's readiness. Adapt only pane/observer renderer types; host factory still returns fixed ScratchValidationClient.

**Errors:**
- `SupersededValidation` when Expected rejection of retired unaccepted work; scheduler suppresses only once the immutable candidate is obsolete.
- `ValidationUnavailable` when Current creation/readiness/timeout/delivery/termination failure; fail closed with staged draft retained using existing failed UI.

**Preconditions:**
- S003task10 only under approved HLD7; retain the existing HLD6 scheduling/control repairs. No public IPC/shared contract/storage/proof schema changes. Fixed client/engine control algorithms and host factory remain unchanged; the shared configured serializer repair is separately specified below.
- Implementation modules: existing vscode-plugin/src/panels/scratch-validation-client.ts retains fixed proof client and exports narrow interface; proposed vscode-plugin/src/panels/scratch-browser-validation.ts owns renderer facade and fixed worker/Blob factory. Existing factory name remains callable (re-export if moved); type-only renderer adaptations in vscode-plugin/src/panels/scratch-editor-webview.ts and vscode-plugin/src/panels/scratch-markdown-milkdown.ts. No new service/config flag/general-purpose restart policy.
- Retained implemented baseline protection, not a newly proposed redesign: keep the approved shared configured text repair and fixed validation/client/host/engine/source predicates while completing the new Find corrections. [[c60]]

**Postconditions:**
- Ownership/cardinality: one pane owns one facade; facade owns0or1 current fixed client/worker/Blob generation, one active run plus at most the newest queued run and one exact candidate ticket. Multiple panes independent. Monotonic facade generation plus child epoch and exact ticket reference fence callback/result/control authority even if child requestId repeats.
- Initial creation eager for existing await ready. After successful initialization, ordinary discardCandidate on new typing retires a matching active UNACCEPTED run: remove current ownership/increment generation and clear active/queued references first, then child.dispose unlistens, terminates worker, revokes Blob and rejects its job; settle all owned promises exactly once. No synthetic success/refusal/proof and no canonical source change. Repeated typing while no child exists does not create workers.
- Replacement is lazy: only a subsequent eligible run (after unchanged300ms due or existing explicit-action expedite) creates one child from fixed bytes. No full validation or worker per keystroke; no max-wait. If typing supersedes while replacement startup/run is pending, retire that unaccepted generation and wait for another eligible run. With no work outstanding, ordinary discard keeps a confirmed warm base. No speculative parallel/replacement pool; termination is requested before creation. Browser API exposes no join/physical thread-exit acknowledgement; one owned live generation is the guarantee, not a zero-duration OS teardown claim.
- Scheduler remains one immutable active candidate/latest candidate. Existing synchronous pane stage/discard followed by scheduler.stage finishes before rejected promise catch/finally runs; thus current() is false for superseded work and no fatal UI. Old finally may release only its own run; do not add an early active=false path that permits overlapping digest/proof jobs. Before-validator intent digest remains current-checked; retirement does not move full intent validation into the keystroke path. Preserve latest due=lasttyping+300 across canonical acknowledgements/refresh; only explicit existing expedite bypasses it.
- Accepted handoff is pinned: acceptCandidate succeeds only for exact latest returned ticket belonging to current child; mark pin synchronously on successful control delivery. Ordinary typing invalidates unaccepted work but forwards existing discard(false) without killing/clearing accepted ticket. No new validation is forwarded while pinned; retain at most newest run awaiting pin release (normal pane eligibility already blocks pending handoff). Exact confirm uses unchanged identity/baseVersion+delta/source/digest checks; release pin only after client returns success. Explicit revoke/invalidate/dispose may release under existing lifecycle authority; typing alone never does. Failed/mismatched confirmation fails closed/revokes through existing invalidation, never adopts a base. Never silently kill accepted work to meet deadline.
- After retirement the new client starts with fresh random epoch/empty verifier and receives full real current canonical source/baseKey and latest immutable draft/expectedIntent/identity via separate bounded base and validate messages. It independently parses/roundtrips/verifies source and draft, keeps candidate proof and needs exact canonical confirmation. Do not seed a verified cache from old hashes, old retained bytes, staged/accepted-but-unconfirmed text or a defaultemptybase. Host validates separately as before.
- Readiness and errors are generation-owned: immutable ready resolves/rejects first startup only, not a promise reused for replacements. available reflects current ready child&&!closed. Each queued/run caller awaits that generation's ready with existing15000ms client deadline; supersession is cancellation, crash/startup/timeout is terminal facade failure retaining draft. No automatic retry loop after real failure, no fallback synchronous main-thread proof. Stale ready/result/error/rejection/finally callbacks cannot close or pump the replacement, resolve a new caller, revive proof or alter UI.
- Shutdown detaches ownership before cleanup, disposes child once, settles queued/active promises, clears tickets/timers/listeners and revokes every created Blob URL including constructor/listen/post exceptions. Cleanup failure is terminal; never create another child after uncertain teardown. Browser terminate has no awaitable completion; retain primary error and attempt URL/listener cleanup in finally. Accepted physical crash/disposal also fails closed; pin does not manufacture durability.
- Keep host factory, Node termination await, fixed engine/client algorithms, codecVersion2/message validators and all sc1/source/recovery/action/native IPC unchanged; only the shared configured text serializer callback behavior is repaired as authorized by HLD7. Preserve Save/Undo/Redo/autosave/lock/Send drain barriers, conflict/delete/reload/interruption and copyable recovery. No automatic Send, source normalization on open, formatting/history/selection changes or list/index behavior changes.
- Pane proposal integration must check acceptCandidate(ticket)===true before calling state.authorize. A false result must retain staged text, revoke/discard via existing failure path and never authorize/post draftapply; do not continue merely because a result carried a digest. Exact success followed by state.authorizefalse explicitly revokes as today. This closes control-delivery failure at the new facade integration boundary.

### 3.3 `configureScratchSchema`

```typescript
configureScratchSchema(ctx: Ctx): void
```

**Parameters:**
- `ctx: Ctx` — Existing public Milkdown configuration context used by live Crepe and createScratchBackgroundCodec before InitReady.

**Returns:** `void` — Existing configuration callback; adds no API, message, schema, dependency or runtime switch.

**Errors:**
- `SerializationFidelityRefusal` when Existing exact-intent, semantic/source-spelling or protected-span checks cannot prove the serialized draft lossless; retain source and copyable staged draft with no apply.
- `SerializedSizeRefusal` when Final encoded UTF8 source or existing wire message exceeds unchanged1MiB/2MiB limits; refuse without clipping/truncation.

**Preconditions:**
- Only approved HLD7's S003task10 shared-config compatibility repair. Production change is confined to vscode-plugin/src/panels/scratch-markdown-codec.ts; existing configureScratchSchema name/signature and image-schema configuration remain.
- Use public remarkStringifyOptionsCtx from installed @milkdown/kit/core. The installed remark-stringify/mdast serializer merges custom handlers over its default handlers; no new dependency or vendor-source/private-field patch.
- The live createScratchCrepe already registers crepe.editor.config(configureScratchSchema); createScratchBackgroundCodec already registers config(configureScratchSchema). Preserve both registration paths and prove effective parity in the real browser/worker.
- Retained implemented baseline protection, not a newly proposed redesign: keep the approved shared configured text repair and fixed validation/client/host/engine/source predicates while completing the new Find corrections. [[c60]]

**Postconditions:**
- During configuration, update remarkStringifyOptionsCtx by returning a new options object and a shallow copy of its configured handlers map. Delete only the copy's text override, allowing installed default text serialization. Preserve every other option/handler reference, including strong/emphasis/code/link/image/GFM behavior. Do not mutate a shared/global vendor handler map or introduce a general serializer service.
- The installed default text handler performs contextual escaping with neighboring-node/construct information. The reproduced ordinary paragraph value 'Retain dirty ' serializes canonically as 'Retain dirty&#x20;\n\n# Dirty\n' and reparses to the identical configured document intent. Existing host source verifier accepts this spelling; decimal &#32; aliases are not substituted because the host canonical spelling check rejects them.
- Support ordinary unmarked leading/trailing/repeated/whitespace-only ASCII space and tab text only when exact configured intent and host roundtrip/source-spelling checks pass. Preserve internal word spacing and ordinary Unicode as data. Do not pretrim text/intent, remap marks or apply a blanket regex/entity transformation across Markdown, code, links, URLs, captions or protected raw syntax.
- No generic acceptance claim for marked-edge spaces or synthetic multiline text. Existing vendor transformations that change mark ownership, normalize code/text or lose structure must continue to fail exact comparison, with staged Markdown copyable and canonical source unchanged. Refusal assertions explicitly cover these prototype limitations rather than weakening the predicate.
- scratchDocumentIntent, scratchIntentDigest, sameScratchDocument, ScratchValidationClient class body, scratchValidationEngine, native host source codec/verifier and acceptance predicates remain byte-identical. SCRATCH_CODEC_VERSION stays2 because wire fields/schema/node/mark identity are unchanged; fresh same-release editor/validator assets are qualified together using exact schema/serializer/intent proof hashes, never cross-version cache adoption.
- Opening/lock/selection and Find-only operations never serialize into a source write. Only an explicit actual document edit uses the repaired serializer through existing300ms idle or explicit-action drain; native Save/Undo/Redo/autosave/lock/Send and accepted proof pinning remain existing authority.
- Apply existing UTF8 serialized-note and encoded-message guards after escaping. No raw-note bound reduction, truncation, expansion exemption or keystroke full-validation fallback. Escaped overflow remains a visible refusal with full draft recovery.
- Implementation evidence must preserve original failed25timing attempts, earlier scheduling/control/Find-paint reports, BUILDround19/current authoring failure and every decimal/hex/default-handler diagnostic outcome. Final-source safety/parity/affected regressions first, then floor/current native lifecycle and full1MiB Find/40typing serially with original thresholds and cleanup; stop for correction if either target fails.

### 3.4 `ScratchFindSession`

```typescript
new ScratchFindSession(deps: FindDependencies): ScratchFindSession
```

**Parameters:**
- `deps: FindDependencies` — Existing typed Doc/caret/viewport/worker/changed ownership; a proposed optional private observation callback emits bounded metadata only.

**Returns:** `ScratchFindSession` — Existing private per-pane component; no public/host/worker protocol or persisted contract change.

**Errors:**
- `FindUnavailable` when Retain current query/source and existing local failure path for actual projection/worker/reveal failure; stale callbacks have no authority.

**Preconditions:**
- Existing S003 private ownership under HLD7; no source, validation, native action or Send authority. [[c60]]

**Postconditions:**
- Keep isCurrent(p) as exact result/paint identity. Add a proposed internal reveal-permission predicate requiring that same current identity AND the session live reveal intent. A historical p.reveal hint alone is insufficient. revealed(p) consumes only its matching current intent; stopReveal revokes immediately without invalidating valid highlights or forcing a full repaint. Query/explicit navigation may create a new intent; passive source edits, readonly refreshes and viewport replies never rearm a completed/cancelled one. Existing Code loop must recheck permission after each await and immediately before toggle/unfold/scroll. [[c61]] [[c62]] [[c63]]
- Keep one logical current anchor independently of whether a presentation is presently ready or Searching. Preserve existing prose/code positions and a caption-local UTF16 occurrence offset with its mapped owner. Map the anchor through every coalesced Doc change, including when the previous presentation has already been cleared; do not silently fall back to caret on the second edit. Resolve caption offset into the latest exact projection only when the owner/content/range survived. Deleted/replaced/changed owners or invalid/surrogate-splitting offsets use the explicit bounded mapped-position/caret fallback. Clear obsolete owner/Doc references on query change, close/dispose or loss of anchor. No selection transaction, source serialization, persisted ID or cross-pane anchor sharing. [[c61]]
- Preserve75ms query and100ms Doc trailing delays, one preparing projection/one in-flight worker request/latest desired snapshot, epoch/Doc/query/request fences, complete literal counts and bounded index/window/replies. Rapid navigation already accumulates its pending target correctly; retain that control and do not rewrite it as a defect. No source validation on Find operations. [[c60]] [[c61]]
- No unconditional RAF/deadline fallback is authorized. Diagnose first within the existing S003-owned client/projection/worker/view/code/integration modules. A delayed debounce with healthy frame cadence may justify a bounded same-deadline frame/timer wake with once-only settlement/cancellation; projection, worker boot/scan, view/reveal or observer delay requires a correction in that evidenced layer. Retain every original bound and no new service, worker pool, public API/flag or private vendor patch. A fresh fast run or a fake late timer alone does not establish the original cause. [[c60]]
- If needed for native observation, use optional private phase callbacks on existing controller/view dependencies with a no-op production default, bounded closed numeric/stamp records and exception-isolated delivery. No global release hook, note/query text, runtime flag, timer override, async logging/provider call, source change or extra validation. Test-owned copied-asset code may bind those private callbacks; fixture globals/observers never ship. [[c66]] [[c67]]

### 3.5 `ScratchFindView`

```typescript
new ScratchFindView(deps: FindViewDependencies): ScratchFindView
```

**Parameters:**
- `deps: FindViewDependencies` — Existing pane/current/unavailable/viewport/Doc-map/revealed callbacks plus a proposed required live reveal-permission callback, separately from current paint validity.

**Returns:** `ScratchFindView` — Existing private per-pane component; no public/host/worker protocol or persisted contract change.

**Errors:**
- `FindUnavailable` when Retain current query/source and existing local failure path for actual projection/worker/reveal failure; stale callbacks have no authority.

**Preconditions:**
- Existing S003 private ownership under HLD7; no source, validation, native action or Send authority. [[c60]]

**Postconditions:**
- Both prose/caption reveal and the Code adapter must check live current intent immediately before a reveal side effect. Painting already-valid current results after readonly refresh remains allowed; it must not scroll if the session consumed or revoked intent. Keep existing passive Searching range/count retention and no automatic reveal after source edits. [[c62]] [[c63]]
- Map logical anchors through the complete existing transaction mapping, carrying owner deletion/replacement information when necessary, and notify FindSession even during coalesced Searching. Preserve stable normal spans/current rectangle overlays, exact owned-caption DOM checks and existing metadata-only addToHistory=false transactions. New observation is metadata-only and never enters draft capture or changes the document. [[c62]]

### 3.6 `ScratchFindBar`

```typescript
new ScratchFindBar(actions: { query(value: string): void; move(delta: -1 | 1): void; close(): void; retry(): void }): ScratchFindBar
```

**Parameters:**
- `actions: { query(value: string): void; move(delta: -1 | 1): void; close(): void; retry(): void }` — Existing pane-local form callbacks; source/native actions remain outside the bar.

**Returns:** `ScratchFindBar` — Existing private per-pane component; no public/host/worker protocol or persisted contract change.

**Errors:**
- `FindUnavailable` when Retain current query/source and existing local failure path for actual projection/worker/reveal failure; stale callbacks have no authority.

**Preconditions:**
- Existing S003 private ownership under HLD7; no source, validation, native action or Send authority. [[c60]]

**Postconditions:**
- One navigation eligibility rule is phase-ready AND not composing. Apply it to pointer action callbacks and Prev/Next disabled state; recompute on compositionstart, compositionend and every state update, including an old-query reply during composition and an unchanged final query. Keyboard guards remain in the pane too. Publish only the committed query at compositionend; preserve native textbox focus/history and existing IME Escape handling. No automatic Send or host mutation. [[c64]] [[c65]]

## 4. Data model changes

### 4.1 `FindSession (existing pane-private ephemeral state)` — invariant-change

Ownership/cardinality: one ScratchEditorPane owns zero-or-one active FindSession; each session owns one current exact PM Doc reference, query generation, document generation, worker lifetime and current-match anchor. One document may have multiple independent panes/sessions; none share query/index/count. No LMDB/Lance/registry/file metadata, recovery record or host-protocol field. Session state: closed, empty, searching, ready(count>0), no-match(count0 after successful complete scan), unavailable. Existing source/draft/lock authority is never delegated to this model. Proposed repair adds explicit live reveal authority independent of immutable paint hints and one mapped logical anchor retaining caption-local UTF16 offset through coalesced edits. One pane owns one session; a session owns at most one anchor/current intent, no cross-pane or persistent ownership. Invalid/deleted/replaced anchor owners fall back explicitly and old references are released. [[c60]] [[c61]]

**Call sites:**
- `vscode-plugin/src/panels/scratch-editor-webview.ts`
- `vscode-plugin/src/panels/scratch-find-client.ts`
- `vscode-plugin/src/panels/scratch-find-view.ts`

### 4.2 `Searchable projection (proposed, ephemeral)` — new

Rendered-text definition: search semantic text nodes in headings, paragraphs, lists, task labels, quotes, table cells, link labels and literal fenced/inline code. Adjacent inline text split by formatting remains one searchable run. A hard break/new textblock/cell/code/opaque atom is a hard match boundary, so a single-line query never jumps blocks. Owned image captions that are visibly rendered from caption/title are separate runs with an exact owned figcaption locator; hidden alt/URL/path values, Markdown delimiters, image pixels and generated KaTeX/MathML output are not text runs. Formula source inside an opaque math atom is not treated as visible prose. This explicit scope is shown in help. The image renderer already supplies owned figcaption text; no schema or formatting change. Search uses the immutable live PM document even while its draft is pending, including code not currently mounted in a CM viewport; never innerHTML/DOM-wide text traversal, saved bytes or canonical snapshot. Projection has immutable UTF16 offset->PM text ranges/code-node-relative offsets/owned-caption mapping. Boundaries prevent unrepresentable cross-atom ranges. Build in <=4ms yielding slices; abort publication if the Doc reference changes. Full admitted1MiB source coverage is mandatory, without truncating content or limiting matches.

**Call sites:**
- `vscode-plugin/src/panels/scratch-editor-webview.ts`
- `vscode-plugin/src/panels/scratch-markdown-milkdown.ts`
- `vscode-plugin/src/panels/scratch-markdown-codec.ts`

### 4.3 `Literal query and match index (proposed)` — new

Single-line literal, Unicode-aware case-insensitive matching by an escaped RegExp with fixed gu flags; no regex syntax, fuzzy/semantic matching, replace, selection-only mode, accent stripping or NFKC normalization. Preserve whitespace; empty query means 'Type to find', not every empty position. Reject NUL/newline and query>4096UTF8bytes visibly rather than silently clipping. Escape all regex metacharacters; treat query/content as data. Non-overlapping matches use exact returned UTF16 from/to indices, never lowercasing a string and assuming lengths stay equal. Full exact count in source order, current index0-based internally; display1-based N of M. Initial active match is at/after the captured live caret, with wrap. Query changes reset from that anchor; document edits prefer the mapped prior match anchor, else current caret. Next/previous wraps modulo complete count; zero/unavailable/searching disable it. No false count while partial/stale.

**Call sites:**
- `vscode-plugin/src/panels/scratch-editor-webview.ts`

### 4.4 `Find worker session and windows (proposed private protocol)` — new

One fixed bundled browser worker owned only while Find is open, separate from configured/host validation workers and with no native/API/LLM access. One scan in progress plus latest coalesced desired snapshot; doc/query generations and worker epoch are monotonic and echoed on scan/window results. Projected text<=2MiB UTF8 including structural separators; private scan envelope<=4MiB; exact full match offsets are retained as Uint32 pages<=16MiB, derived from the bounded projection, with no count clipping. Worker retains only the latest complete index. Main-thread requests a window of <=1000 visible matches plus current; response<=32KiB and closed validated numeric shape includes exact total/current range, no note text. Current-only nearest/move/window lookup uses retained ordered offsets, no full rescan on navigation/scroll. Request IDs bind latest navigation intent too. Validate integer ranges/boundaries/count/ordering/byte limits before mapping; reject rather than fabricate readiness. Query changes debounce75ms; doc changes coalesce after100ms idle; main projection yields<=4ms. A2-second scan/reveal timeout terminates/revokes only this worker, clears count/decorations, retains query/source and exposes Retry. Closing releases text/index/worker immediately. All timers/results are scoped to the session/Doc/query/request; stale replies never scroll, highlight or steal focus.

**Call sites:**
- `vscode-plugin/src/panels/scratch-editor-webview.ts`
- `vscode-plugin/src/panels/scratch-editor-html.ts`

### 4.5 `View-only match presentation (proposed)` — new

Own one PM PluginKey per pane and view-only metadata/decorations; dispatch no step, attribute, replace or selection change and set addToHistory=false. At most1000 viewport decorations plus current prevent million-mark DOM growth; the full exact index remains navigable and the bar explains that highlighting follows the viewport. Refresh viewport windows through throttled scroll/resize, without rescanning document. Use PM inline decorations spanning text fragments, and a real CM StateField/ViewPlugin installed through public Crepe CodeMirror config.extensions for code ranges. PM inline decorations are not claimed to reach opaque CM content. Identify a CM view only inside the owning PM nodeDOM(codeNodePos), via public EditorView.findFromDOM or the configured extension's registered view; require CM text==that live PM code node before applying code-relative effects. Lazy/offscreen code views are scrolled into visibility and awaited with a bounded generation-checked wait; never use private nodeview.cm or global DOM indices. Owned image-caption highlights use ephemeral DOM Ranges/CSS Highlight API under the owned figcaption, with a qualified presentation-only fallback if the runtime lacks support; never wrap/replace caption children or change the source node. Test actual target hosts rather than assume CSS Highlight support.

**Call sites:**
- `vscode-plugin/src/panels/scratch-editor-webview.ts`
- `vscode-plugin/src/panels/scratch-editor.css`

### 4.6 `Reveal and keyboard ownership (proposed)` — new

When moving to a folded code match, get the exact current live CM view; inspect foldedRanges and dispatch unfoldEffect for each existing folded range hiding/intersecting the match, then scroll the CM match and outer block into view after layout. These effects carry no changes or selection. Recheck session/Doc/query/navigation identity after every await and account for sticky toolbar height; preserve query focus and caret. Existing general heading folding is absent; do not introduce it, mutate Markdown heading attrs or claim artificial test-only heading folds satisfy ac2. No folding preference is persisted and close need not refold content that navigation revealed. Current installed preview renderer does not provide a generic preview-mode toggle contract: if a matching code view cannot be revealed without a source/private-state change, report unavailable rather than count a successful navigation. Read-only and editable CM state must both qualify. Form-control selection for query editing never becomes a note Send selection.

**Call sites:**
- `vscode-plugin/src/panels/scratch-editor-webview.ts`

### 4.7 `Configured renderer executor generation and handoff owner (proposed ephemeral)` — new

Private facade state: initial-starting, ready, validating-unaccepted, candidate-unaccepted, pinned, vacant-after-retirement, failed, disposed; one owned child descriptor with generation/client and once-onlycleanup, optional active/newestqueued, exact ticketowner. Child owns wire epoch/request/revision/proof; facade owns lifecycle only. Pin owns one accepted candidate until confirmation or explicit existing revoke; new runs cannot overwrite it. Shared host remains fixed, no persistent or public model changes. Relationships: pane->facade1:1; facade->currentchild1:0..1; child->worker/blob1:1; facade->acceptedhandoff1:0..1; no cross-pane sharing. These are ephemeral ownership relationships documented in prose/sequence, no database ERD needed.

**Call sites:**
- `vscode-plugin/src/panels/scratch-validation-client.ts`
- `vscode-plugin/src/panels/scratch-editor-webview.ts`
- `vscode-plugin/src/panels/scratch-markdown-milkdown.ts`

### 4.8 `Configured serializer text-handler override (existing private configuration)` — invariant-change

Existing one-to-many consumer relationship is preserved: one configureScratchSchema definition supplies per-instance configuration to each live pane codec and configured worker codec. Each context receives a fresh handler-map copy; remove only the text override so installed contextual default escaping preserves ordinary edge whitespace. No new entity, field, worker message, ownership relationship, persistent metadata or wire version. S001 owns this configuration; approved HLD7 permits open S003task10 repair and qualification. Exact intended text/marks/schema, canonical host spelling, source spans and byte bounds remain mandatory.

**Call sites:**
- `vscode-plugin/src/panels/scratch-markdown-codec.ts`
- `vscode-plugin/src/panels/scratch-editor-webview.ts`
- `vscode-plugin/src/panels/scratch-markdown-milkdown.ts`
- `vscode-plugin/src/panels/scratch-validation-browser-worker.ts`

### 4.9 `Find diagnostic sample (test-owned metadata)` — new

One measured native input owns its known query/corpus expectation and bounded phase/identity/paint evidence. Use renderer performance.now for renderer intervals; correlate other processes by stamp without subtracting unrelated clocks. At most64phase records and32focus/visibility transitions per sample; retain frame count/min/max/last-gap summaries from existing benchmark RAF checks instead of adding a frame loop. Overflow is explicit failed/incomplete evidence, never silent clipping. Include schedule/due/fire, projection start/end, worker post/reply, current paint/reveal identity and environment transitions; no production note/query payload logging. Retain failure/progress data even when the renderer or RPC exits. Diagnostic profiles stay separate from final qualification if their overhead changes execution. No storage-schema/daemon/proof/IPC change. [[c66]] [[c67]] Closed proposed phase enum: scheduled, debounce-fired, projection-start, projection-end, worker-post, worker-reply, presentation, reveal-check, reveal-complete, paint, cancel, failure. Records carry renderer at, pane session, controller revision and available epoch/Doc/query/request identity; never rebind pre-request events to an unrelated later request. Aggregate repeated same-phase/same-identity checks by count/first/last rather than losing distinct transitions. With observation absent, avoid record allocation; callback failure cannot affect Find or any source action. [[c66]] [[c67]]

**Call sites:**
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-native-cdp.ts`
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-find-performance-host.ts`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)
- [Component dependencies](./component-dependency.html)

## 6. Error paths

**Error cases**

- **Stale search/navigation after typing, external replacement, query change, close or worker replacement** (recoverable)
  - Detection: Compare exact captured PM Doc reference plus pane session, worker epoch, doc/query generation and latest window/navigation request before accepting results and after every async reveal/layout wait.
  - Response: Discard without decoration, scroll or focus changes. Current document-changing transactions clear stale count/highlights and schedule only the latest snapshot; do not classify discarded work as no-match.
  - User impact: Searching state briefly replaces count; only current live results become navigable.
- **Worker initialization/crash/timeout or private-protocol bounds failure** (recoverable)
  - Detection: Worker error/messageerror,2-second deadline or closed runtime validation of UTF8 envelope, range pages, finite integer counts/indices and request ownership.
  - Response: Terminate/revoke only find worker; clear highlights/count, retain input and show Find unavailable with Retry. Keep renderer draft, validation executors, recovery, lock, Save and explicit Send unchanged. Do not fallback to saved-note search or truncate note/index.
  - User impact: Find unavailable is distinct from no matches; user can retry or close.
- **Code match cannot be mapped or revealed in its current inner editor** (recoverable)
  - Detection: Owning PM nodeDOM no longer exists, lazy CM view misses deadline, CM document does not exactly match current PM code node, or generation changes while waiting; matching range remains folded/occluded after layout.
  - Response: Superseded work drops silently; real reveal failure shows Could not reveal this match with Retry and leaves current navigation unconfirmed. Never access private CM nodeview fields or focus/select another pane.
  - User impact: No false successful navigation; original note and caret retained.
- **Query outside supported literal input** (recoverable)
  - Detection: At input/compositionend, reject CR/LF/NUL or >4096UTF8bytes before publishing a query; literal regex is fully escaped and uses only fixed gu flags.
  - Response: Keep input for editing and show a specific validation message, clear prior results and disable navigation. Never interpolate HTML or interpret regex input.
  - User impact: User can shorten/correct query; no source data changes.
- **Pane initialization/fatal validation failure or text-editor fallback** (recoverable)
  - Detection: Existing S001 init/failed/disposed state and fallback ownership before find activation or in controller lifecycle.
  - Response: Disable/close local find and destroy owned work before editor teardown. Use existing fallback/recovery UI without changing its copyability, admission or pending-state restrictions.
  - User impact: Find does not mask or override the authoritative editor error.
- **Replacement startup or owned executor failure** (recoverable)
  - Detection: Blob/Worker creation, listener/init delivery throws; child ready/run rejects on error/messageerror or existing15000ms timeout; cleanup fails.
  - Response: Fence generation before cleanup, reject own promises once, retain original primary error and try all listener/worker/URL cleanup in finally. Mark facade terminal failed; no hidden automatic retry, cache adoption or source mutation. Current candidate error reaches existing pane recovery UI; obsolete candidate errors are ignored by scheduler identity.
  - User impact: Staged text remains copyable; existing recovery/fallback controls retain pending-draft restrictions.
- **Retired callbacks and forged/replayed proof controls** (recoverable)
  - Detection: Facade generation/client ownership differs, exact ticket object not current child candidate, or existing client epoch/request/base/identity/digest/version validation fails.
  - Response: Drop stale callbacks without touching newer active state; returnfalse for stale accept/confirm and never route it to another child. Failed current confirmation follows existing invalidation/refusal; no proof transfer across workers.
  - User impact: No stale canonical write or invisible proof adoption.
- **Accepted proof remains pending during newer typing** (recoverable)
  - Detection: Facade pin set by successful acceptCandidate and not consumed by successful exact confirm or existing explicit revocation.
  - Response: Do not retire or send a new validation to pinned child. Queue at most newest caller if any; ordinary pane eligibility already blocks this. On confirm/control release validate queued request source/baseKey against exact confirmed canonical source/version/digest before pumping; reject obsolete base as superseded so scheduler reacquires actual snapshot after its current check fails. Never relabel a queued request or synthesize its intent. Existing control failure is terminal; queued promises settle on revoke/disposal.
  - User impact: Existing native action/pending acknowledgement barrier remains authoritative even if this extends latency; deadline cannot justify losing accepted proof.
- **Proof acceptance/control delivery fails after successful validation** (recoverable)
  - Detection: acceptCandidate exactticket returnsfalse after staleownership, postfailure or clientclosed; state.authorize is gated on that boolean.
  - Response: Do not authorize/apply the draft. Retain local staged Markdown, revoke any remaining unaccepted authority and use existing validation failure/recovery path; host stays independent.
  - User impact: Visible retained draft instead of unverified canonical update.
- **Configured or native codec cannot preserve exact text, marks or source spelling after serializer repair.** (recoverable)
  - Detection: Existing expected-intent digest, codec equivalence, semantic/protected-span or raw spelling roundtrip check returns false; this includes marked-edge transformations and decimal entity aliases.
  - Response: Use existing visible refusal and retain full staged Markdown for copying; do not authorize or apply a proof, trim data, normalize expected intent, broaden allowed syntax or relax host checks.
  - User impact: Unsupported transformations remain unapplied with canonical source preserved; ordinary reproduced trailing-space edit must pass all independent checks after repair.
- **Canonical escaping expands final note or message beyond existing bound.** (recoverable)
  - Detection: Existing UTF8 serialized-note size or encoded message-fit check exceeds1MiB/2MiB after escaping.
  - Response: Refuse through existing bounded-message/draft-recovery path, without truncating text or raising limits.
  - User impact: Source remains intact and full unapplied draft remains copyable; no new lower raw-note cap.
- **Readonly/viewport reapply tries to replay a consumed or source-cancelled reveal.** (recoverable)
  - Detection: Compare exact current presentation/request identity and the independent live reveal permission immediately before each effect and after awaits.
  - Response: Keep valid paint/count, refuse scroll/toggle/unfold without live authority, abort the old Code loop. Only a new explicit Find action may rearm.
  - User impact: User scroll/focus intent remains in control; locked/editable synchronization does not jump the note.
- **A caption-local or pending logical anchor loses its owner/range during coalesced edits.** (recoverable)
  - Detection: Apply all current transaction mappings and owner deletion checks, verify surviving caption/content and valid UTF16/scalar offsets against the latest projection.
  - Response: Preserve a surviving occurrence; otherwise clear obsolete references and use the documented bounded mapped-position/caret fallback. Never treat an old projection as current.
  - User impact: Unrelated edits retain the current occurrence; actual owner/text replacement falls back predictably.
- **Pointer navigation or an old-query ready reply occurs during composition.** (recoverable)
  - Detection: Check the same current bar phase and composing flag for every navigation path and state update.
  - Response: Keep navigation disabled/inert until compositionend publishes the final query. Preserve native IME/textbox behavior.
  - User impact: The old query does not navigate while the new query is being composed.
- **A measured Find sample is slow but has missing/overflowed phase, paint-identity or foreground evidence.** (recoverable)
  - Detection: Validate bounded trace completeness, captured current stamp/range/geometry, focus/visibility interval transitions and frame summaries; reject stale/same-count foreign markers.
  - Response: Retain the failing/invalid sample and classify cause as unknown or environment-invalid; do not select a fast retry, relax limits, disable throttling or claim a timer root cause. Diagnostic failure does not authorize source/proof changes.
  - User impact: Qualification stays incomplete with an auditable reason rather than a false latency success.
- **A diagnostic observation callback or observer context fails/disposes.** (recoverable)
  - Detection: Observe callback/transport error, lost execution context, disposal generation or explicit trace-overflow flag.
  - Response: Exception-isolate optional app observation; preserve Find/source authority and mark diagnostic evidence incomplete. Detach observer listeners/socket and settle pending reads once. Never replay native input after a read/context race.
  - User impact: No source or action replay; incomplete measurements are reported honestly.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Empty, whitespace-only, Unicode, regex-looking, combining/astral text or repeated characters | Empty means no scan; spaces are literal. Unicode gu literal semantics, no accent/NFKC normalization or locale folding. Regex metacharacters are ordinary text. Non-overlapping full exact count; no UTF16-offset assumptions after lowercasing. Worker returns no source text. |
| Many matches in a full1MiB note and scrolling through offscreen text | Count all matches and navigate to every one. Retain compact full index in worker with bounded pages; request <=1000 viewport decorations plus current. Never allocate a million DOM marks, silently cap counts or rescan the whole note on scroll/navigation. Clearing/closing releases retained data. Projection and scan include actual live content while validation is pending. |
| Match split across bold/italic/link-mark text nodes, table cells, hardbreaks, opaque atoms, code and visible captions | Adjacent inline marks within one text run match naturally with mapped ranges. Structural/hardbreak/atom boundaries prohibit cross-run matches. Code uses PM text with CM-relative offsets, owned visible captions use exact caption offsets. Link URL/image path/hidden alt, Markdown delimiters, image pixels and generated math render are outside the declared rendered-text search universe. Query help makes scope visible. |
| Caption highlight API absent on a supported runtime | Do not invent an unqualified generic fallback. Proposed concrete fallback: derive DOM Range client rectangles under the exact owned figcaption and paint pointer-events:none overlay rectangles in a pane-owned layer outside editorRoot. Bound to viewport window, refresh after layout/scroll, validate caption text equality and generation before use. No wrapping/replacing caption nodes, source edits or PM-selection changes; qualify both native targets. If neither precise route works, fail the caption reveal/highlight test and block build rather than silently skip it. |
| Nested existing CodeMirror folds, lazy code nodeview, locked note | Count folded text from PM document. Resolve only owning CM view, unfold all ranges hiding the target with public effects then scroll inside/outer views, retaining query focus and lock. Use effect-only updates without document or selection changes. No heading-fold feature is added and no synthetic heading fold substitutes for a real collapsed code test. |
| IME composition, Enter/ShiftEnter, Ctrl/Cmd+F, Escape, Tab, Save and Undo/Redo while query owns focus | Composition owns its keys and input until compositionend. Enter navigates, ShiftEnter reverses, Tab follows labelled controls, Escape closes and restores still-valid invoking focus. Query edit Undo/Redo stays native; Ctrl/Cmd+S retains S001 document action/barrier. Find intercepts only its scoped shortcuts and never steals picker/recovery field history. |
| Two panes on the same note, rapid next/previous, lock toggle, external edit and native Undo/Redo | Find state and worker are per pane, not per file. Latest navigation request alone may scroll. Recompute on new exact PM doc while preserving query, and preserve independent canonical/draft and lock behavior; selection-only/view-only effects never stage/serialize/validate a draft. |
| Clicking lock, image/link actions, explicit Send or deleting while find is open | Existing authoritative S001 actions retain behavior. Find does not flush or await host acknowledgements. Hide ordinary Send when find activates; pending explicit Send keeps its own lifecycle. Find bar/query are not included in note selections. Delete/disposal tears down pending find work and no late result reopens UI. |
| New typing arrives before intent digest finishes, during replacement startup, just before ready/result, after validation but before accept, or after accept before confirm | Only active unaccepted executor may retire; no per-keystroke replacement. Digest computes once for current eligible immutable candidate and checks current before run. Synchronous acceptance pins before next event; stale result has no candidate ticket authority. Keep newest typing+300ms deadline and check after all awaits. |
| Base changes while latest candidate is idle, running or queued; accepted same-source canonical confirmation | No deadline reset from host traffic. Existing eligible/current checks compare actual source version/digest and draft generation; queued work is never rebound to a new source. Exact same-source version delta0 remains supported; changed source delta1 required. New epoch fully verifies source and latestdraft. |
| Continuous typing, repeated ordinary discard without active work, multiple independent panes, explicit Save expedite or teardown in startup | No continuous maximum wait/fullvalidation/worker churn. Idle warm child retained if nothing obsolete; active unaccepted retired once then remains vacant until run. Pane isolation exact; explicit expedite is existing barrier only. Dispose idempotent/no replacement; each Blob URL and listener cleaned including partially constructed worker. |
| Plain paragraph text 'Retain dirty ' before existing '# Dirty\n', and unmarked leading/repeated/whitespace-only space/tab paragraphs. | Installed default contextual text serializer emits canonical references only where needed; reparse gives exact intended text/marks and unchanged native source verifier admits canonical spellings. Original native dirty-delete case must complete with actual dirty native document and protected delete. |
| Literal ampersands/reference-looking strings, Markdown punctuation/backslashes, Unicode, CRLF, inline/fenced code, links/destinations and captions. | Use installed contextual escaping and unchanged node handlers. Exact renderer/worker intent/serializer/schema parity and host source spelling/protected spans must hold; no global replacement of Markdown or code. |
| Marked leading/trailing spaces and synthetic multiline schema text from diagnostic matrix. | Assert explicit refusal whenever vendor mark relocation/newline normalization changes exact intent. No silent acceptance, mark relocation or claim of complete whitespace support; original and copyable draft survive. |
| Multiple live contexts and configured workers share vendor default handler object. | Each configuration clones options/handler map and deletes only its own text override; original shared map and all non-text handler references remain unmutated. |
| A valid current presentation still carries reveal=true after success or source interaction. | Paint identity may remain valid but live reveal permission is false; readonly reapplication cannot scroll. |
| Several source edits arrive while Find is already Searching, including before a multi-match caption. | Carry/map the same logical anchor through each change, preserving a surviving caption offset; no caret reset merely because the presentation is temporarily absent. |
| Composition ends with the same value; a ready reply arrives before it ends. | Eligibility recomputes correctly; no stuck enabled/disabled buttons and no premature navigation/query publication. |
| Ctrl/Cmd+Shift+F, Alt-modified or combined unowned shortcuts from prose/code/query. | Leave workbench/native ownership intact; plain intended Ctrl/Cmd+F still opens local Find. |
| Counts match but marker belongs to an older query/Doc/request or the wrong same-count match. | Exact paint verification rejects it; two-RAF timing alone cannot pass a stale location. |

**Invariants to preserve**

- S001 live state, native TextDocument/undo/save authority, independent300ms-idle validation, recovery and no initialization write remain intact. The s1 analyzer and direct observer reads establish that view-only/docChanged=false transactions bypass draft capture. [[c2]]
- Find never posts a new host bridge message, requests native write/admission, calls the daemon saved index or lets a query become chat input. Existing actual-selection/click-only Send is preserved (s1 analyzer plus keyboard/selection source verification). [[c3]]
- S002 saved-only list search, current-query focus, generation fence, local guarded deletion and both cross-story fixes remain untouched; completed build and qualification records are historical evidence, not a claim of fresh S003 execution. [[c4]]
- Supported1MiB notes/2MiB host messages,150ms median keystroke-to-render and1500ms canonical-ack criteria remain unchanged; active-find loading must not reintroduce synchronous full-document validation on every keystroke. [[c5]]
- Pinned7.23.0 public PM/CM integration and actual existing CM folded ranges must be verified by production browser/native tests; vendor private fields and unrelated settings details elements are not supported seams. [[c6]]
- Fresh scheduling analyzer/direct-source corroboration: fixed ScratchValidationClient exact object proof lifecycle and source verification stay authoritative, host factory/document-owned executor remains fixed. Retirement is browser-only lifecycle; no source/codec/cache shortcut. [[c10]]
- Existing T10current1681.2ms failed record/all25attempts remain; successful HLD/LLD design changes do not satisfy performance. Full1500ms/300ms/1MiB/2MiB gates remain. [[c11]]
- One existing configureScratchSchema is applied to live Crepe and configured background worker; exact intent schema and native proof/source authority are preserved. Restore only the installed default text serialization via an immutable options/handler-map copy; no protocol/version/schema field change. [[c47]]
- HLD7 permits this bounded codec repair under open task10; retain completed-story records, IDs, original failures and unchanged size/timing criteria. Unsupported transformations still fail closed. [[c48]]
- Keep isCurrent paint validity separate from once-consumable reveal authority and retain logical anchors across Searching; all source/selection/native/proof authority stays with existing owners. [[c60]]
- No timing repair without phase attribution or explicit residual-risk decision; retain all failed/slow/invalid samples, original trusted workloads/clocks and bounds. Polling observations may not call Page.bringToFront or replay input. [[c67]]

## 7. Test strategy

**Test framework:** `Existing node:test/assert, canonical Node22 coordinator, actual configured Milkdown/CodeMirror/Blob workers and original private-display native fixtures. All31approved PLAN3 named tests remain; add exactly five consolidated groups (36total in next PLAN) under existing task10, no task/issue renumbering or reset of tasks1-9. New trusted modifier/IME/cancel checks are separate fixtures in the existing task10 live evidence, leaving original native authoring and133Find/40typing workloads intact. Diagnostic sweeps are distinct from final qualification; exact paint verification is strengthened without moving the input/two-RAF clock or excluding samples. Source/test freeze, current asset/source/tool/corpus hashes and full original both-host safety/regression/native/timing sequence remain mandatory. [[c60]] [[c67]] [[c68]] Exact paint proof binds the requested query/Doc/request and expected global occurrence to the actual prose/code/caption target, not just a marker class or count. Capture identity/geometry at the original paint endpoint before yielding; independent fixture corpus/DOM verification may occur after taking that endpoint timestamp but cannot accept a later replacement paint. Negative cases with equal counts and wrong target identity must fail. [[c67]]`

**Test levels**

- **unit** — Pure protocol/model/anchor correctness and bounded controller lifetimes; fake clocks prove controlled behavior only.
  - Subjects: `Find contracts reject invalid identities bounds and cross-channel messages without changing host protocols`, `Live PM projection preserves Unicode inline marks structural boundaries code and caption offsets`, `Full-bound yielding projection supersession preserves complete live content without serialization`, `Literal Unicode scan returns complete non-overlapping counts and exact offsets without regex interpretation`, `Worker index pages windows wrap and navigation remain bounded for dense full-bound matches`, `Find session rejects stale Doc query worker and navigation generations through timeout Retry and close`, `Find bar retains pane-local query and reports complete empty searching match and unavailable states`, `Renderer retirement releases obsolete validation while preserving the latest300ms idle deadline and bounded ownership`, `Accepted renderer proofs remain pinned through typing and reject stale forged and replayed ticket controls`, `Replacement readiness epoch callbacks failures and disposal settle promises and clean every owned worker listener and Blob`, `Configured text serializer restores canonical whitespace escaping without mutating shared handler maps`, `Mapped Find anchors preserve caption occurrences across coalesced source edits and reject lost owners`
  - Fixtures: `Preserve existing approved named cases; promote the review counterexamples through the build, not by importing docs evidence. Add separate native Find modifier/IME/cancellation cases so original authoring/performance inputs and133/40sample workloads remain unchanged. Existing real package test must assert archivedFindworker bytes/hashes and all fixture markers.`
- **integration** — Actual configured editor/worker/browser flows, exact native-source/proof guards and observer-negative cases; no fake success for real-host coverage.
  - Subjects: `Pinned public PM CodeMirror and caption seams qualify view-only behavior and deduped dependencies`, `Fixed local find worker boots under production CSP and releases owned resources without host calls`, `Prose and caption highlights remain precise view-only and viewport-bounded on actual live editor`, `Caption highlight fallback scroll resize and stale-generation cleanup preserve source and selection`, `Actual nested CodeMirror folds unfold and highlight current matches while locked or editable`, `Lazy offscreen CodeMirror ownership stale reveal and failure paths never target another pane or mutate source`, `Whole-note Find keyboard IME close focus native field history Save and explicit Send ownership hold`, `Production find browser covers full corpus races windowing folded code captions and no-write invariants`, `Affected S001 S002 editor recovery native adapter host store menu browse and deletion regressions pass`, `Failed renderer proof acceptance prevents authorization and retains the staged draft`, `Real configured workers retire obsolete computation and independently verify the full current canonical base after replacement`, `Renderer scheduling repair preserves source native actions recovery and saved-list boundaries under production regressions`, `Canonical whitespace edits preserve exact live worker and native-source fidelity while unsupported transformations remain refused`, `Production backend extension VSIX and rollback preserve fixed local find assets source bytes and compatibility`, `Live reveal authority prevents completed or cancelled scroll replay across readonly and viewport updates`, `IME composition blocks pointer and keyboard match navigation until query commit`, `Exact Find shortcut modifiers preserve workbench search and native field ownership`, `Native Find observation preserves input semantics and proves phase-bound current-match paint without focus mutation`
  - Fixtures: `Preserve existing approved named cases; promote the review counterexamples through the build, not by importing docs evidence. Add separate native Find modifier/IME/cancellation cases so original authoring/performance inputs and133/40sample workloads remain unchanged. Existing real package test must assert archivedFindworker bytes/hashes and all fixture markers.`
- **live** — Original supported-floor/current private-display native authoring/actions/recovery and full-size Find/typing evidence, plus separate new trusted Find edge cases.
  - Subjects: `Floor and current native VSCode prove trusted Find entry live locked results folded code and focus`, `Affected native authoring lifecycle pending actions and recovery preserve source drafts and explicit Send`, `Full-bound cold warm and dense query-to-paint cohort meets approved500ms p95 with complete counts`, `Mounted150ms p95 and lazy2second match-reveal cohorts retain every slow cold and failed sample`, `Active Find preserves original full1MiB typing acknowledgement render and action recovery budgets on both hosts`
  - Fixtures: `Preserve existing approved named cases; promote the review counterexamples through the build, not by importing docs evidence. Add separate native Find modifier/IME/cancellation cases so original authoring/performance inputs and133/40sample workloads remain unchanged. Existing real package test must assert archivedFindworker bytes/hashes and all fixture markers.`
- **smoke** — Real VSIX/local CSP/dependency/rollback and final exact test accounting; historical evidence is not relabeled current.
  - Subjects: `Final11task acceptance audit maps current case source runtime corpus tool and native timing evidence`
  - Fixtures: `Preserve existing approved named cases; promote the review counterexamples through the build, not by importing docs evidence. Add separate native Find modifier/IME/cancellation cases so original authoring/performance inputs and133/40sample workloads remain unchanged. Existing real package test must assert archivedFindworker bytes/hashes and all fixture markers.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Find contracts reject invalid identities bounds and cross-channel messages without changing host protocols`, `Pinned public PM CodeMirror and caption seams qualify view-only behavior and deduped dependencies`, `Live PM projection preserves Unicode inline marks structural boundaries code and caption offsets`, `Full-bound yielding projection supersession preserves complete live content without serialization`, `Literal Unicode scan returns complete non-overlapping counts and exact offsets without regex interpretation`, `Worker index pages windows wrap and navigation remain bounded for dense full-bound matches`, `Find session rejects stale Doc query worker and navigation generations through timeout Retry and close`, `Fixed local find worker boots under production CSP and releases owned resources without host calls`, `Prose and caption highlights remain precise view-only and viewport-bounded on actual live editor`, `Caption highlight fallback scroll resize and stale-generation cleanup preserve source and selection`, `Actual nested CodeMirror folds unfold and highlight current matches while locked or editable`, `Lazy offscreen CodeMirror ownership stale reveal and failure paths never target another pane or mutate source`, `Find bar retains pane-local query and reports complete empty searching match and unavailable states`, `Whole-note Find keyboard IME close focus native field history Save and explicit Send ownership hold`, `Production find browser covers full corpus races windowing folded code captions and no-write invariants`, `Affected S001 S002 editor recovery native adapter host store menu browse and deletion regressions pass`, `Floor and current native VSCode prove trusted Find entry live locked results folded code and focus`, `Affected native authoring lifecycle pending actions and recovery preserve source drafts and explicit Send`, `Full-bound cold warm and dense query-to-paint cohort meets approved500ms p95 with complete counts`, `Mounted150ms p95 and lazy2second match-reveal cohorts retain every slow cold and failed sample`, `Active Find preserves original full1MiB typing acknowledgement render and action recovery budgets on both hosts`, `Renderer retirement releases obsolete validation while preserving the latest300ms idle deadline and bounded ownership`, `Accepted renderer proofs remain pinned through typing and reject stale forged and replayed ticket controls`, `Replacement readiness epoch callbacks failures and disposal settle promises and clean every owned worker listener and Blob`, `Failed renderer proof acceptance prevents authorization and retains the staged draft`, `Real configured workers retire obsolete computation and independently verify the full current canonical base after replacement`, `Renderer scheduling repair preserves source native actions recovery and saved-list boundaries under production regressions`, `Configured text serializer restores canonical whitespace escaping without mutating shared handler maps`, `Canonical whitespace edits preserve exact live worker and native-source fidelity while unsupported transformations remain refused`, `Production backend extension VSIX and rollback preserve fixed local find assets source bytes and compatibility`, `Final11task acceptance audit maps current case source runtime corpus tool and native timing evidence`, `Live reveal authority prevents completed or cancelled scroll replay across readonly and viewport updates`, `Mapped Find anchors preserve caption occurrences across coalesced source edits and reject lost owners`, `IME composition blocks pointer and keyboard match navigation until query commit`, `Exact Find shortcut modifiers preserve workbench search and native field ownership`, `Native Find observation preserves input semantics and proves phase-bound current-match paint without focus mutation` |
| `ac2` | `Find contracts reject invalid identities bounds and cross-channel messages without changing host protocols`, `Pinned public PM CodeMirror and caption seams qualify view-only behavior and deduped dependencies`, `Find session rejects stale Doc query worker and navigation generations through timeout Retry and close`, `Fixed local find worker boots under production CSP and releases owned resources without host calls`, `Prose and caption highlights remain precise view-only and viewport-bounded on actual live editor`, `Caption highlight fallback scroll resize and stale-generation cleanup preserve source and selection`, `Actual nested CodeMirror folds unfold and highlight current matches while locked or editable`, `Lazy offscreen CodeMirror ownership stale reveal and failure paths never target another pane or mutate source`, `Find bar retains pane-local query and reports complete empty searching match and unavailable states`, `Whole-note Find keyboard IME close focus native field history Save and explicit Send ownership hold`, `Production find browser covers full corpus races windowing folded code captions and no-write invariants`, `Affected S001 S002 editor recovery native adapter host store menu browse and deletion regressions pass`, `Floor and current native VSCode prove trusted Find entry live locked results folded code and focus`, `Affected native authoring lifecycle pending actions and recovery preserve source drafts and explicit Send`, `Full-bound cold warm and dense query-to-paint cohort meets approved500ms p95 with complete counts`, `Mounted150ms p95 and lazy2second match-reveal cohorts retain every slow cold and failed sample`, `Active Find preserves original full1MiB typing acknowledgement render and action recovery budgets on both hosts`, `Renderer retirement releases obsolete validation while preserving the latest300ms idle deadline and bounded ownership`, `Accepted renderer proofs remain pinned through typing and reject stale forged and replayed ticket controls`, `Replacement readiness epoch callbacks failures and disposal settle promises and clean every owned worker listener and Blob`, `Failed renderer proof acceptance prevents authorization and retains the staged draft`, `Real configured workers retire obsolete computation and independently verify the full current canonical base after replacement`, `Renderer scheduling repair preserves source native actions recovery and saved-list boundaries under production regressions`, `Configured text serializer restores canonical whitespace escaping without mutating shared handler maps`, `Canonical whitespace edits preserve exact live worker and native-source fidelity while unsupported transformations remain refused`, `Production backend extension VSIX and rollback preserve fixed local find assets source bytes and compatibility`, `Final11task acceptance audit maps current case source runtime corpus tool and native timing evidence`, `Live reveal authority prevents completed or cancelled scroll replay across readonly and viewport updates`, `Native Find observation preserves input semantics and proves phase-bound current-match paint without focus mutation` |
| `ac3` | `Find session rejects stale Doc query worker and navigation generations through timeout Retry and close`, `Fixed local find worker boots under production CSP and releases owned resources without host calls`, `Prose and caption highlights remain precise view-only and viewport-bounded on actual live editor`, `Caption highlight fallback scroll resize and stale-generation cleanup preserve source and selection`, `Actual nested CodeMirror folds unfold and highlight current matches while locked or editable`, `Lazy offscreen CodeMirror ownership stale reveal and failure paths never target another pane or mutate source`, `Find bar retains pane-local query and reports complete empty searching match and unavailable states`, `Whole-note Find keyboard IME close focus native field history Save and explicit Send ownership hold`, `Production find browser covers full corpus races windowing folded code captions and no-write invariants`, `Affected S001 S002 editor recovery native adapter host store menu browse and deletion regressions pass`, `Floor and current native VSCode prove trusted Find entry live locked results folded code and focus`, `Affected native authoring lifecycle pending actions and recovery preserve source drafts and explicit Send`, `Full-bound cold warm and dense query-to-paint cohort meets approved500ms p95 with complete counts`, `Mounted150ms p95 and lazy2second match-reveal cohorts retain every slow cold and failed sample`, `Active Find preserves original full1MiB typing acknowledgement render and action recovery budgets on both hosts`, `Renderer retirement releases obsolete validation while preserving the latest300ms idle deadline and bounded ownership`, `Accepted renderer proofs remain pinned through typing and reject stale forged and replayed ticket controls`, `Replacement readiness epoch callbacks failures and disposal settle promises and clean every owned worker listener and Blob`, `Failed renderer proof acceptance prevents authorization and retains the staged draft`, `Real configured workers retire obsolete computation and independently verify the full current canonical base after replacement`, `Renderer scheduling repair preserves source native actions recovery and saved-list boundaries under production regressions`, `Configured text serializer restores canonical whitespace escaping without mutating shared handler maps`, `Canonical whitespace edits preserve exact live worker and native-source fidelity while unsupported transformations remain refused`, `Production backend extension VSIX and rollback preserve fixed local find assets source bytes and compatibility`, `Final11task acceptance audit maps current case source runtime corpus tool and native timing evidence`, `Live reveal authority prevents completed or cancelled scroll replay across readonly and viewport updates`, `Mapped Find anchors preserve caption occurrences across coalesced source edits and reject lost owners`, `IME composition blocks pointer and keyboard match navigation until query commit`, `Exact Find shortcut modifiers preserve workbench search and native field ownership`, `Native Find observation preserves input semantics and proves phase-bound current-match paint without focus mutation` |

## 8. Migration

**State before:** S001 BUILD69(24tasks/42namedtests) and S002 BUILD47(16tasks/36namedtests) complete; S003tasks1-9passed, task10BUILD20failed, task11notadmitted. HLD7 and LLD4/PLAN3 are approved; LLD5 is an unapproved narrow proposal. Serializer9958e07ab and previous retirement/control/Searching corrections are implemented. Full review on unchanged23sourcehashes found four interaction defects;71existingtests and fresh current1.148native3suites/133Find/40typing diagnostics pass, but original floor952.2/989.3ms remains unexplained. Review data, graph limits and all original failures remain retained. [[c60]] [[c69]]

**State after:** The proposed complete correction uses explicit live reveal authority, coalesced logical/caption anchors, composition-aware pointer eligibility and exact modifier ownership. Test observation is non-focus-mutating, phase/identity-bound and exact about painted location; package assertions bind the actual Find worker. No performance success is claimed until an evidenced correction and full frozen-source both-host gates; if bounded diagnosis cannot attribute the old miss, preserve that unresolved status and require a specific human residual-risk decision rather than an automatic pass. [[c60]]

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Supersede unapproved LLD5 with this complete LLD6 and obtain explicit human approval. Then author/present/approve PLAN4 preserving11taskIDs/issues/order/dependencies and31old namedtests while adding five task10groups (36total). Keep completed S001/S002/tasks1-9 and all failure history. No new production edits before both gates. [[c60]] — ↩ rollbackable
2. Promote all four review counterexamples into durable regressions and implement the explicit private Find state/bar/view/pane corrections together. Keep serializer9958e07ab, fixed proof/client/engine/native authority and existing rapid-navigation control unchanged. No new ISSUE per defect inside the still-open Story. [[c60]] — ↩ rollbackable
3. Add optional exception-isolated private phase metadata callbacks where required and bind them only through fixed test-owned copied assets; make native observer reads non-focus-mutating and context-fenced. Strengthen exact requested-match paint/negative tests and interval focus/frame evidence without timer, clock, source, corpus or original native input changes. [[c60]] — ↩ rollbackable
4. Run one complete instrumented diagnostic sweep across both hosts, plus at most one paired original-versus-read-only-observer comparison on the affected floor. All attempts are labeled/retained separately. Before any further repeat state a new concrete hypothesis and required observation; never repeat unchanged just to select a pass. Choose the smallest evidenced correction within existing S003-owned modules. Late debounce plus healthy frames is required before a frame/timer wake; other phases get their own scoped correction. If cause stays unverified after this bounded work, retain blocking evidence and present the concrete residual-risk decision; no invented fix, hidden override or budget change. [[c60]] — ↩ rollbackable
5. Once corrections and targeted regressions pass, freeze final runtime/test source. Run safety/exact configured codec/real worker/fullbounds then all affected offline/typechecks; original floor native authoring/actions/lifecycle and separate new Find native edge checks, floor original133Find/40typing; current original native plus new edges, current original133Find/40typing, serial private displays. Every mandatory failure stops for correction. Retain all samples/failures/skips/timeouts, source/assets/runtime/tools/corpus hashes and confirmed cleanup; no selected passing retry. [[c60]] — ↩ rollbackable
6. Commit implementation/evidence and submit task10 once through registered validation with all mapped named cases and honest live results. A300second MCP response deadline is not a verdict: verify matching late canonical BUILD/TESTS outcome before retry. Keep the separately tracked outcome-retrieval issue outside this Story. Task11 begins only after actual task10pass. [[c60]] — ↩ rollbackable
7. Complete task11 real-VSIX archive-byte/CSP/compatibility/rollback and36case finalaudit against the same qualified assets. Explicitly require find-worker.js in emitted/list/archive checks and full fixture-marker scan. Final human BUILD approval/completion remain separate; no disabled automated review call. [[c60]] — ↩ rollbackable
8. Rollback restores the prior Find integration/assets without note/recovery rewrite; the established canonical serializer/proof protections remain. Dispose new listeners/observer handles/anchors, retain original/draft data and historical failures. Rollback or a fresh passing diagnostic does not qualify timing or erase the unresolved gate. [[c60]] — ↩ rollbackable

**Backward compat:** No public/daemon IPC API or persistent schema is added or changed; no minimum daemon increase. Plain note bytes/sc1/sc3/native document/recovery semantics are retained. Within the rich scratchpad pane, Ctrl/Cmd+F deliberately becomes whole-note Find including code rather than a code-block-local bar; unrelated editors/forms retain their ownership. Text-editor fallback continues to use VS Code's own Find. No heading-folding, replace, source-only metadata matching, note attachments or shared search contract is introduced. Scheduling adds only a private structural renderer interface/facade; existing factory name/call operations retained, independent host client and private proof wire version2 unchanged. No daemon minimum increase or release gate for deprecated IDE fork. No new API, storage field, native IPC method, schema/proof field or wire codec version. All .md files remain standard Markdown and no file is normalized on open. Preserve unsupported-source/raw-span refusal and protected edits. Canonical references can cause an older rich renderer to refuse a note safely; do not claim lossless old-codec editing or downgrade by stripping references. Existing native Save/Undo/Redo/backup/conflict and exact URI/recovery/delete/Send guards remain. New deltas affect only private S003 controller/bar/view/code and its existing pane/fixture integration. No public IPC, worker protocol, daemon minimum, source/schema/proof/storage/flag/service change. Fixed validation owners and original native authoring inputs remain unchanged; explicit test-only read mode preserves default input action delivery and never replays it. Exact same workload/clock semantics are retained with stricter observation and declared harness hashes. [[c60]]

## 9. Alternatives considered

### 9.1 a1: Retain owners and repair behavior with evidence-led timing — **CHOSEN**

Keep existing private Find contracts; fix the four reproduced defects and attribute latency before changing its delivery layer.

One pane-local controller remains the owner of current query/Doc/worker identity and live reveal/anchor state. Bar and view consume explicit eligibility and reveal authority rather than treating stale presentation hints as permission. Native diagnostic reads become non-focus-mutating with bounded phase/identity evidence and exact-current paint verification. All existing S001/S002/source/proof/native/codec owners and hard limits remain. A scheduler change is conditional on a captured bottleneck in an existing S003-owned layer, not an unconditional frame fallback.

### 9.2 a2: Repair interactions and install unconditional frame/timer debounce

Apply the four interaction corrections while always adding a foreground frame wake alongside each debounce timer.

Retain the same private Find/source/native boundaries and75/100ms delays but add one monotonic deadline token with frame and timer wake ownership on every query/Doc schedule. Keep existing one preparing/inflight/newest desired pump. Controlled delayed-timer tests establish the new fallback's behavior; the same current-paint/native performance gates still apply.

**Rejected because:** Broader scheduling ownership without proven need; reserve only as a conditional implementation after healthy-frame/late-debounce evidence.

## 10. UX

- [UX mock](./ux-mock.html)

## 11. References

- **[[c1]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md#63-story-story-2846f076fd5f785f-s3` — "S003 private live-buffer find, highlight, wraparound navigation and collapsed-section reveal; no shared contract."
- **[[c2]]** `analyze-bundle` `vscode-plugin/src/panels/scratch-markdown-milkdown.ts` — "Analyzer located observeScratchMarkdown and its callers; direct source confirms docChanged/host-transaction guards and300ms-idle independent staging/verification."
- **[[c3]]** `analyze-bundle` `vscode-plugin/src/panels/scratch-editor-webview.ts` — "Analyzer located existing ScratchEditorPane/createScratchCrepe. Direct source verifies editorViewCtx registration, native form history/Save keyboard guard, selected-text Send capture, readonly setup, "
- **[[c4]]** `analyze-bundle` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/CROSS-STORY-FIX-QUALIFICATION.json` — "Completed S002 saved-only list architecture; split t10/t16 fixes and historical qualification disclosed. Source and BUILD records directly inspected for this S003 impact analysis."
- **[[c5]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/LLD.md` — "Existing1MiB source/2MiB messages and accepted150msmedian render/1500mscanonical-ack limits with300msidle, native recovery and independent admission remain binding."
- **[[c6]]** `code` `vscode-plugin/node_modules/@milkdown/components/src/code-block/view/node-view.ts` — "Installed7.23.0 source check supplements analyzer: opaque/lazy CodeMirror view, focused-only forwarding and public configured extension seam. Installed CodeMirror basicSetup includes folding; findFrom"
- **[[c7]]** `analyze-bundle` `vscode-plugin/src/panels/__tests__/scratch-editor-production-browser.test.ts` — "Test discovery plus direct read ground canonical node:test, actual production Chrome bundle/CSP/no-write/locked-Send assertions and the existing native fixture family."
- **[[c8]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/BUILD.md` — "S001 completed24tasks; source/native lifecycle, recovery, explicitSend and full-bound earlier qualification are retained, with source and failure history rather than presumed fresh S003 evidence."
- **[[c9]]** `code` `vscode-plugin/src/panels/scratch-editor-html.ts` — "Existing HTML admission checks fixed local resources and nonce policy; Find proposes the same trusted fixed-code worker packaging pattern without source/query interpolation or a new host message."
- **[[c10]]** `analyze-bundle` `vscode-plugin/src/panels/scratch-validation-client.ts` — "Fresh five-probe analysis located fixed client/observer/scheduler/factory; graph usage/model incomplete. Direct source corroborates exact ticket/epoch controls and publication-only discard."
- **[[c11]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-PERFORMANCE.json` — "Final current resumed canonical acknowledgement1681.2ms exceeds1500ms; original failed record retained."
- **[[c12]]** `doc` `https://html.spec.whatwg.org/multipage/workers.html#dom-worker-terminate` — "Worker termination aborts running script and discards tasks; the API exposes no awaitable thread-exit acknowledgement. Replacement retains generation fences and measured startup cost."
- **[[c13]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md` — "Approved revision6 explicitly permits renderer-only obsolete unaccepted scheduling repair under existing S003task10, preserving S001 ownership and native host authority."
- **[[c40]]** `stakeholder` `User chat — Milkdown direction selected, 2026-11-27` — "User rejected clipboard/two views, requested embeddable JS Markdown libraries, checked Milkdown and said it looks good. Normal VS Code save behavior accepted; Send requires a click and only inserts in"
- **[[c41]]** `doc` `https://milkdown.dev/docs/api/crepe` — "Crepe has a configurable floating selection toolbar; library controls and plugins are owned by the embedding application. Source confirms editable control and customizable tooltip; no integration/roun"
- **[[c42]]** `doc` `https://code.visualstudio.com/api/extension-guides/custom-editors` — "CustomTextEditorProvider renders an owned webview over a VS Code TextDocument; changes must synchronize to that document."
- **[[c46]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-PERFORMANCE.json` — "Final foreground floor passes; final foreground current resumed sample39 is1681.2ms."
- **[[c44]]** `code` `vscode-plugin/src/panels/scratch-idle-validation.ts:15-67` — "One running immutable candidate and the latest typing generation."
- **[[c45]]** `code` `vscode-plugin/src/panels/scratch-validation-client.ts:139-168` — "Superseded work loses candidate publication rights; only explicit revocation also clears an established source proof."
- **[[c47]]** `analyze-bundle` `insrc_analyze_step codec discovery` — "configureScratchSchema is shared by live Crepe and createScratchBackgroundCodec. Exact configured intent/equivalence and existing proof/version2 handshake remain. Usage/model graph incomplete; direct "
- **[[c48]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md` — "Approved HLD revision7 permits bounded configured serializer repair within open task10; S001 keeps ownership, exact checks and fixed host/client/engine authority remain."
- **[[c49]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-WHITESPACE-DIAGNOSIS.json` — "Reported ordinary paragraph loses its trailing space on configured reparse. Canonical hexadecimal references preserve intent and pass unchanged host spelling checks; decimal aliases and marked/multili"
- **[[c50]]** `code` `vscode-plugin/node_modules/@milkdown/core/src/__internal__/remark-handlers.ts` — "Installed Milkdown custom text handler returns ordinary text ending in whitespace unchanged; native mdast default text handler uses contextual state.safe escaping. Implementation uses only public conf"
- **[[c51]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-DEFAULT-TEXT-PROTOTYPE.json` — "Temporary default-text-handler prototype passes exact intended ordinary paragraph whitespace; source/host/matrix results and all unsupported cases are diagnostic, not production native/performance qua"
- **[[c60]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/comprehensive-review/review.txt` — "Full review: four reproduced interaction defects,71existing passing tests, current native/performance diagnostics, unresolved original floor cause and consolidated fix set."
- **[[c61]]** `code` `vscode-plugin/src/panels/scratch-find-client.ts` — "Live reveal flag is independent of an immutable presentation; current caption anchor drops local offset and pending presentation can be absent during coalesced edits."
- **[[c62]]** `code` `vscode-plugin/src/panels/scratch-find-view.ts` — "Current paint, transaction mappings and reveal side effects have distinct ownership."
- **[[c63]]** `code` `vscode-plugin/src/panels/scratch-find-code.ts` — "Asynchronous precise code reveal must recheck live authority after every await and before its effects."
- **[[c64]]** `code` `vscode-plugin/src/panels/scratch-find-bar.ts` — "Pointer callbacks and disabled state currently ignore composing flag."
- **[[c65]]** `code` `vscode-plugin/src/panels/scratch-editor-webview.ts` — "Readonly reuses Find presentation and shortcut does not exclude Shift; existing native/Send/source boundaries remain."
- **[[c66]]** `code` `vscode-plugin/src/panels/__tests__/fixtures/scratch-native-cdp.ts` — "Observation through nativeBrowserAction reconnects and brings the page to the front; a read-only mode must preserve actual input semantics."
- **[[c67]]** `code` `vscode-plugin/src/panels/__tests__/fixtures/scratch-find-performance-host.ts` — "Current benchmark retains133rows and original clocks but lacks phase/interval-focus evidence and checks any visible current marker."
- **[[c68]]** `code` `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` — "Real VSIX exists but explicit Find-worker archive/byte and fixture-marker assertions are missing."
- **[[c69]]** `analyze-bundle` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/comprehensive-review/graph.json` — "Completed deterministic analyzer symbols/import/model/usage/test probes; graph coverage limits supplemented by direct source/reproductions and unchanged23hashes."

## Citations

- **[[c1]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md#63-story-story-2846f076fd5f785f-s3` — "S003 private live-buffer find, highlight, wraparound navigation and collapsed-section reveal; no shared contract."
- **[[c2]]** `analyze-bundle` `vscode-plugin/src/panels/scratch-markdown-milkdown.ts` — "Analyzer located observeScratchMarkdown and its callers; direct source confirms docChanged/host-transaction guards and300ms-idle independent staging/verification."
- **[[c3]]** `analyze-bundle` `vscode-plugin/src/panels/scratch-editor-webview.ts` — "Analyzer located existing ScratchEditorPane/createScratchCrepe. Direct source verifies editorViewCtx registration, native form history/Save keyboard guard, selected-text Send capture, readonly setup, "
- **[[c4]]** `analyze-bundle` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/CROSS-STORY-FIX-QUALIFICATION.json` — "Completed S002 saved-only list architecture; split t10/t16 fixes and historical qualification disclosed. Source and BUILD records directly inspected for this S003 impact analysis."
- **[[c5]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/LLD.md` — "Existing1MiB source/2MiB messages and accepted150msmedian render/1500mscanonical-ack limits with300msidle, native recovery and independent admission remain binding."
- **[[c6]]** `code` `vscode-plugin/node_modules/@milkdown/components/src/code-block/view/node-view.ts` — "Installed7.23.0 source check supplements analyzer: opaque/lazy CodeMirror view, focused-only forwarding and public configured extension seam. Installed CodeMirror basicSetup includes folding; findFrom"
- **[[c7]]** `analyze-bundle` `vscode-plugin/src/panels/__tests__/scratch-editor-production-browser.test.ts` — "Test discovery plus direct read ground canonical node:test, actual production Chrome bundle/CSP/no-write/locked-Send assertions and the existing native fixture family."
- **[[c8]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/BUILD.md` — "S001 completed24tasks; source/native lifecycle, recovery, explicitSend and full-bound earlier qualification are retained, with source and failure history rather than presumed fresh S003 evidence."
- **[[c9]]** `code` `vscode-plugin/src/panels/scratch-editor-html.ts` — "Existing HTML admission checks fixed local resources and nonce policy; Find proposes the same trusted fixed-code worker packaging pattern without source/query interpolation or a new host message."
- **[[c10]]** `analyze-bundle` `vscode-plugin/src/panels/scratch-validation-client.ts` — "Fresh five-probe analysis located fixed client/observer/scheduler/factory; graph usage/model incomplete. Direct source corroborates exact ticket/epoch controls and publication-only discard."
- **[[c11]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-PERFORMANCE.json` — "Final current resumed canonical acknowledgement1681.2ms exceeds1500ms; original failed record retained."
- **[[c12]]** `doc` `https://html.spec.whatwg.org/multipage/workers.html#dom-worker-terminate` — "Worker termination aborts running script and discards tasks; the API exposes no awaitable thread-exit acknowledgement. Replacement retains generation fences and measured startup cost."
- **[[c13]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md` — "Approved revision6 explicitly permits renderer-only obsolete unaccepted scheduling repair under existing S003task10, preserving S001 ownership and native host authority."
- **[[c40]]** `stakeholder` `User chat — Milkdown direction selected, 2026-11-27` — "User rejected clipboard/two views, requested embeddable JS Markdown libraries, checked Milkdown and said it looks good. Normal VS Code save behavior accepted; Send requires a click and only inserts in"
- **[[c41]]** `doc` `https://milkdown.dev/docs/api/crepe` — "Crepe has a configurable floating selection toolbar; library controls and plugins are owned by the embedding application. Source confirms editable control and customizable tooltip; no integration/roun"
- **[[c42]]** `doc` `https://code.visualstudio.com/api/extension-guides/custom-editors` — "CustomTextEditorProvider renders an owned webview over a VS Code TextDocument; changes must synchronize to that document."
- **[[c46]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-PERFORMANCE.json` — "Final foreground floor passes; final foreground current resumed sample39 is1681.2ms."
- **[[c44]]** `code` `vscode-plugin/src/panels/scratch-idle-validation.ts:15-67` — "One running immutable candidate and the latest typing generation."
- **[[c45]]** `code` `vscode-plugin/src/panels/scratch-validation-client.ts:139-168` — "Superseded work loses candidate publication rights; only explicit revocation also clears an established source proof."
- **[[c47]]** `analyze-bundle` `insrc_analyze_step codec discovery` — "configureScratchSchema is shared by live Crepe and createScratchBackgroundCodec. Exact configured intent/equivalence and existing proof/version2 handshake remain. Usage/model graph incomplete; direct "
- **[[c48]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md` — "Approved HLD revision7 permits bounded configured serializer repair within open task10; S001 keeps ownership, exact checks and fixed host/client/engine authority remain."
- **[[c49]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-WHITESPACE-DIAGNOSIS.json` — "Reported ordinary paragraph loses its trailing space on configured reparse. Canonical hexadecimal references preserve intent and pass unchanged host spelling checks; decimal aliases and marked/multili"
- **[[c50]]** `code` `vscode-plugin/node_modules/@milkdown/core/src/__internal__/remark-handlers.ts` — "Installed Milkdown custom text handler returns ordinary text ending in whitespace unchanged; native mdast default text handler uses contextual state.safe escaping. Implementation uses only public conf"
- **[[c51]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-DEFAULT-TEXT-PROTOTYPE.json` — "Temporary default-text-handler prototype passes exact intended ordinary paragraph whitespace; source/host/matrix results and all unsupported cases are diagnostic, not production native/performance qua"
- **[[c60]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/comprehensive-review/review.txt` — "Full review: four reproduced interaction defects,71existing passing tests, current native/performance diagnostics, unresolved original floor cause and consolidated fix set."
- **[[c61]]** `code` `vscode-plugin/src/panels/scratch-find-client.ts` — "Live reveal flag is independent of an immutable presentation; current caption anchor drops local offset and pending presentation can be absent during coalesced edits."
- **[[c62]]** `code` `vscode-plugin/src/panels/scratch-find-view.ts` — "Current paint, transaction mappings and reveal side effects have distinct ownership."
- **[[c63]]** `code` `vscode-plugin/src/panels/scratch-find-code.ts` — "Asynchronous precise code reveal must recheck live authority after every await and before its effects."
- **[[c64]]** `code` `vscode-plugin/src/panels/scratch-find-bar.ts` — "Pointer callbacks and disabled state currently ignore composing flag."
- **[[c65]]** `code` `vscode-plugin/src/panels/scratch-editor-webview.ts` — "Readonly reuses Find presentation and shortcut does not exclude Shift; existing native/Send/source boundaries remain."
- **[[c66]]** `code` `vscode-plugin/src/panels/__tests__/fixtures/scratch-native-cdp.ts` — "Observation through nativeBrowserAction reconnects and brings the page to the front; a read-only mode must preserve actual input semantics."
- **[[c67]]** `code` `vscode-plugin/src/panels/__tests__/fixtures/scratch-find-performance-host.ts` — "Current benchmark retains133rows and original clocks but lacks phase/interval-focus evidence and checks any visible current marker."
- **[[c68]]** `code` `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` — "Real VSIX exists but explicit Find-worker archive/byte and fixture-marker assertions are missing."
- **[[c69]]** `analyze-bundle` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/comprehensive-review/graph.json` — "Completed deterministic analyzer symbols/import/model/usage/test probes; graph coverage limits supplemented by direct source/reproductions and unchanged23hashes."
