<!-- insrc:artifact LLD-2846f076fd5f785f-s3 -->

# LLD: STORY-2846f076fd5f785f-s3 — Find in note (in-pad search)

## Summary

**Epic:** `linked-scratchpads-vs-code`
**HLD base run:** `wf-1796040388599-xrq28c`
**HLD effective hash:** `8f720536b1f9...`
**Tracker:** [insors-ai/insrc#420](https://github.com/insors-ai/insrc/issues/420)

S003 retains pane-local live-text Find, including locked and folded code navigation. This revision adds the HLD6-authorized renderer validation scheduling repair under still-open task10: retire obsolete unaccepted work so the newest idle draft does not wait for its full computation, while retaining accepted proof handoffs and independent host verification. The300ms typing gap, full1MiB source/2MiB messages and1500ms canonical acknowledgement limit remain; current1681.2ms failure is not waived or claimed fixed.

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

S001 completed24tasks/42namedtests owns canonical TextDocument sc1, Milkdown/Crepe, source fidelity, exact-version proof handoffs, independent renderer/host validation, durable native recovery and click-only Send; keep1MiB/2MiB/300ms/150ms render/1500ms acknowledgement bounds. Native host verifier/document-owned executor unchanged. S002 completed16tasks/36namedtests owns saved-only list/index, cap10/cap20/3linepreview, guarded deletion and cross-story menu nonblocking-delivery/overbound-New fixes; no list/index mutation. These historical passing records are not fresh qualification. S003tasks1-9passed, task10failed current resumed1681.2ms while Find gates and floor timing passed; task11pending. Preserve all IDs/failed timing records and requalify both required hosts on current final runtime. Existing Find behavior/source isolation must remain.

**Sources:**
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/BUILD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/TESTS.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/BUILD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/TESTS.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/CROSS-STORY-FIX-QUALIFICATION.json
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-PERFORMANCE.json

## 2. HLD context

> See **HLD-2846f076fd5f785f** § 2. Framework summary

**Rollout phase:** Phase B2 — List, find, dated entries, lifecycle

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Milkdown + Crepe hosted in one VS Code CustomTextEditorProvider pane is private to s1. It owns rendering/editing, per-pane lock/pencil controls, explicit selection Send popup, versioned transaction/document synchronization, local asset packaging and TextDocument lifecycle integration. It preserves the .md file and sc1 identity, replaces the old textarea/save protocol atomically and retains browse/new/delete/send/list-refresh behavior. Locked mode keeps selection and Send available; a custom tooltip may be needed because default formatting toolbars can hide when read-only. No s8 attachments, s7 metadata persistence, backlinks or search ranking are implemented here. Scheduling compatibility repair: S003's existing open task10 may repair obsolete, unaccepted configured-renderer validation scheduling in the reused S001 pane modules. This is not an ownership transfer: S001 retains sc1, rendering/editing, the validator proof lifecycle and all native TextDocument/recovery/action authority; the independent native host verifier and its document-owned executor are unchanged. The detailed S003 LLD must specify safe retirement, readiness, epoch fencing, accepted-handoff protection and failure handling before implementation. No shared contract, public IPC, storage representation or additional feature surface is introduced. [[c44]] [[c45]] — owns `sc1`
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

**Postconditions:**
- Ctrl/Cmd+F from the note body, inner CodeMirror or find bar opens/focuses query; a toolbar Find button provides a pointer/accessibility path. Reopen retains only this pane's last query until disposal; reload clears it. Do not seed automatically from note selection or send it anywhere.
- Find's local shortcut handling runs before the existing form-control early return, but only claims its own targets. Existing Save barrier and native form Undo/Redo remain intact. Enter/Shift+Enter in query navigate next/previous; buttons do not take editor selection. Ignore navigation and query publication during IME composition; compositionend schedules search. Escape closes an open bar, clears decorations and returns focus to its still-live invoking PM/CodeMirror surface; Escape used by IME is not intercepted. Other native picker/retained-draft textboxes keep their own keyboard handling.
- Opening Find hides the selection-Send popup and invalidates its unsubmitted capture; it does not cancel an already submitted explicit Send. While Find owns focus, programmatic highlight/reveal must not expose Send. Only a later genuine note selection restores normal S001 behavior. No find operation calls flusher, stages a draft, serializes Markdown, applies WorkspaceEdit, changes lock, selection or undo history.
- Count and navigation remain bound to the current exact PM Doc. On docChanged immediately invalidate navigation/presentation identity and disable controls; retain prior painted window/count only as visibly searching, never as current results. Map prior anchor when possible and schedule current scan without automatic reveal. New source pointer/focus cancels pending code reveal; explicit query/navigation restores deliberate reveal. Metadata/selection-only transactions do not rescan. Closing/disposal invalidates pending results and releases worker/highlight/DOM listeners.
- API signatures and host bridge remain unchanged. Planned implementation modules are explicitly proposed: vscode-plugin/src/panels/scratch-find.ts (model/projection/client), vscode-plugin/src/panels/scratch-find-view.ts (PM/CM presentation), vscode-plugin/src/panels/scratch-find-worker.ts (fixed literal scan). Existing vscode-plugin/src/panels/scratch-editor-webview.ts owns integration; existing CSS/HTML/esbuild packaging carries local assets only.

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
- S003task10 only, approved HLD6 ownership exception; no publicIPC/shared contract/storage/proof schema changes. Existing fixed client/engine and host factory remain unchanged in behavior.
- Implementation modules: existing vscode-plugin/src/panels/scratch-validation-client.ts retains fixed proof client and exports narrow interface; proposed vscode-plugin/src/panels/scratch-browser-validation.ts owns renderer facade and fixed worker/Blob factory. Existing factory name remains callable (re-export if moved); type-only renderer adaptations in vscode-plugin/src/panels/scratch-editor-webview.ts and vscode-plugin/src/panels/scratch-markdown-milkdown.ts. No new service/config flag/general-purpose restart policy.

**Postconditions:**
- Ownership/cardinality: one pane owns one facade; facade owns0or1 current fixed client/worker/Blob generation, one active run plus at most the newest queued run and one exact candidate ticket. Multiple panes independent. Monotonic facade generation plus child epoch and exact ticket reference fence callback/result/control authority even if child requestId repeats.
- Initial creation eager for existing await ready. After successful initialization, ordinary discardCandidate on new typing retires a matching active UNACCEPTED run: remove current ownership/increment generation and clear active/queued references first, then child.dispose unlistens, terminates worker, revokes Blob and rejects its job; settle all owned promises exactly once. No synthetic success/refusal/proof and no canonical source change. Repeated typing while no child exists does not create workers.
- Replacement is lazy: only a subsequent eligible run (after unchanged300ms due or existing explicit-action expedite) creates one child from fixed bytes. No full validation or worker per keystroke; no max-wait. If typing supersedes while replacement startup/run is pending, retire that unaccepted generation and wait for another eligible run. With no work outstanding, ordinary discard keeps a confirmed warm base. No speculative parallel/replacement pool; termination is requested before creation. Browser API exposes no join/physical thread-exit acknowledgement; one owned live generation is the guarantee, not a zero-duration OS teardown claim.
- Scheduler remains one immutable active candidate/latest candidate. Existing synchronous pane stage/discard followed by scheduler.stage finishes before rejected promise catch/finally runs; thus current() is false for superseded work and no fatal UI. Old finally may release only its own run; do not add an early active=false path that permits overlapping digest/proof jobs. Before-validator intent digest remains current-checked; retirement does not move full intent validation into the keystroke path. Preserve latest due=lasttyping+300 across canonical acknowledgements/refresh; only explicit existing expedite bypasses it.
- Accepted handoff is pinned: acceptCandidate succeeds only for exact latest returned ticket belonging to current child; mark pin synchronously on successful control delivery. Ordinary typing invalidates unaccepted work but forwards existing discard(false) without killing/clearing accepted ticket. No new validation is forwarded while pinned; retain at most newest run awaiting pin release (normal pane eligibility already blocks pending handoff). Exact confirm uses unchanged identity/baseVersion+delta/source/digest checks; release pin only after client returns success. Explicit revoke/invalidate/dispose may release under existing lifecycle authority; typing alone never does. Failed/mismatched confirmation fails closed/revokes through existing invalidation, never adopts a base. Never silently kill accepted work to meet deadline.
- After retirement the new client starts with fresh random epoch/empty verifier and receives full real current canonical source/baseKey and latest immutable draft/expectedIntent/identity via separate bounded base and validate messages. It independently parses/roundtrips/verifies source and draft, keeps candidate proof and needs exact canonical confirmation. Do not seed a verified cache from old hashes, old retained bytes, staged/accepted-but-unconfirmed text or a defaultemptybase. Host validates separately as before.
- Readiness and errors are generation-owned: immutable ready resolves/rejects first startup only, not a promise reused for replacements. available reflects current ready child&&!closed. Each queued/run caller awaits that generation's ready with existing15000ms client deadline; supersession is cancellation, crash/startup/timeout is terminal facade failure retaining draft. No automatic retry loop after real failure, no fallback synchronous main-thread proof. Stale ready/result/error/rejection/finally callbacks cannot close or pump the replacement, resolve a new caller, revive proof or alter UI.
- Shutdown detaches ownership before cleanup, disposes child once, settles queued/active promises, clears tickets/timers/listeners and revokes every created Blob URL including constructor/listen/post exceptions. Cleanup failure is terminal; never create another child after uncertain teardown. Browser terminate has no awaitable completion; retain primary error and attempt URL/listener cleanup in finally. Accepted physical crash/disposal also fails closed; pin does not manufacture durability.
- Keep host factory, Node termination await, engine codec/version/message validators, all sc1/source/recovery/action/native IPC unchanged. Preserve Save/Undo/Redo/autosave/lock/Send drain barriers, conflict/delete/reload/interruption and copyable recovery. No automatic Send, source normalization on open, formatting/history/selection changes or list/index behavior changes.
- Pane proposal integration must check acceptCandidate(ticket)===true before calling state.authorize. A false result must retain staged text, revoke/discard via existing failure path and never authorize/post draftapply; do not continue merely because a result carried a digest. Exact success followed by state.authorizefalse explicitly revokes as today. This closes control-delivery failure at the new facade integration boundary.

## 4. Data model changes

### 4.1 `FindSession (proposed, ephemeral)` — new

Ownership/cardinality: one ScratchEditorPane owns zero-or-one active FindSession; each session owns one current exact PM Doc reference, query generation, document generation, worker lifetime and current-match anchor. One document may have multiple independent panes/sessions; none share query/index/count. No LMDB/Lance/registry/file metadata, recovery record or host-protocol field. Session state: closed, empty, searching, ready(count>0), no-match(count0 after successful complete scan), unavailable. Existing source/draft/lock authority is never delegated to this model.

**Call sites:**
- `vscode-plugin/src/panels/scratch-editor-webview.ts`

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

**Invariants to preserve**

- S001 live state, native TextDocument/undo/save authority, independent300ms-idle validation, recovery and no initialization write remain intact. The s1 analyzer and direct observer reads establish that view-only/docChanged=false transactions bypass draft capture. [[c2]]
- Find never posts a new host bridge message, requests native write/admission, calls the daemon saved index or lets a query become chat input. Existing actual-selection/click-only Send is preserved (s1 analyzer plus keyboard/selection source verification). [[c3]]
- S002 saved-only list search, current-query focus, generation fence, local guarded deletion and both cross-story fixes remain untouched; completed build and qualification records are historical evidence, not a claim of fresh S003 execution. [[c4]]
- Supported1MiB notes/2MiB host messages,150ms median keystroke-to-render and1500ms canonical-ack criteria remain unchanged; active-find loading must not reintroduce synchronous full-document validation on every keystroke. [[c5]]
- Pinned7.23.0 public PM/CM integration and actual existing CM folded ranges must be verified by production browser/native tests; vendor private fields and unrelated settings details elements are not supported seams. [[c6]]
- Fresh scheduling analyzer/direct-source corroboration: fixed ScratchValidationClient exact object proof lifecycle and source verification stay authoritative, host factory/document-owned executor remains fixed. Retirement is browser-only lifecycle; no source/codec/cache shortcut. [[c10]]
- Existing T10current1681.2ms failed record/all25attempts remain; successful HLD/LLD design changes do not satisfy performance. Full1500ms/300ms/1MiB/2MiB gates remain. [[c11]]

## 7. Test strategy

**Test framework:** `Existing node:test/assert via canonical npm test coordinator (Node22.22.1+ within22), esbuild production bundles, real Chrome production-browser fixtures and existing owned private-X11 VSCode floor/current native harness. Typecheck both existing host/webview configurations. Execute native probes serially on private displays with retained failed attempts and confirmed process cleanup; never automated input on the user's desktop. Current repository fixtures support Linux only; synthetic meta-key tests are not native macOS qualification.`

**Test levels**

- **unit** — Pure correctness and bounded asynchronous state without faking browser/editor success.
  - Subjects: `Literal Unicode matching and PM projection preserve offsets, inline-mark adjacency, structural boundaries, caption scope and exact full counts.`, `Session worker epoch Doc identity query and navigation generations reject stale results; bounded pages windows envelope validation timeout Retry and disposal release owned resources.`
  - Fixtures: `New proposed scratch-find unit worker/projection fixtures with out-of-order messages, exact boundaries and a full1MiB dense corpus.`
- **integration** — Use actual pinned editor/nodeviews and production bundle to prove decorations, source preservation, keyboard ownership and packaged CSP; model-only DOM substitutes cannot prove these.
  - Subjects: `Real production Milkdown/CodeMirror and owned-caption highlighting works on live unsaved text with locked/editable count wrap zero-match clear close and no source draft validation Send or undo changes.`, `Real folded/nested CodeMirror ranges and lazy offscreen views reveal the current match through public effects without source private-field or selection changes; unsupported precise highlight/reveal blocks rather than skips.`, `Find query keyboard and IME preserve native field history S001 Save barrier click-only Send focus lifecycle and S002 saved-list/query/menu/deletion behavior.`, `Production browser CSP worker packaging host/webview typechecks and VSIX include the fixed find worker and exclude fixture instrumentation.`
  - Fixtures: `Extend vscode-plugin/src/panels/__tests__/scratch-editor-production-browser.test.ts and relevant actual-pane fixtures; add proposed S003 find browser tests.`, `Use existing scratch-editor-state/pane/native/idle/host/menu/list-browser tests; assert unchanged source bytes, PM doc/version, staged sequence, source IPC/messages and Send count across every view-only find action.`, `Exercise many matches beyond1000decorations and viewport windows; match all real code text including folded/lazy nodes and caption fallback; no artificial heading fold used as acceptance evidence.`
- **live** — Validate trusted keyboard/focus and full-bound performance on actual supported floor/current hosts, preserving S001 and S002 guarantees.
  - Subjects: `Supported-floor and current native VSCode on private Linux displays prove Ctrl/Cmd+F dispatch focus count navigation folded code locked/live drafts Escape IME/native form ownership Save Undo Redo recovery and no automatic Send.`, `Full1MiB adversarial/dense matches and code/prose/caption notes qualify cold/warm query-to-paint p95<=500ms and mounted-match navigation p95<=150ms; separately report lazy reveal<=2s with no omitted cold slow or failed samples.`, `With Find active and repeated query/navigation at full1MiB retain S001<=150ms median trusted-keystroke-to-render and<=1500ms ordinary p95/latest burst sustained/resumed canonical acknowledgement including unchanged300ms idle; preserve pending Save/Undo/Redo/lock/Send and process-interruption recovery.`
  - Fixtures: `Extend existing vscode-plugin/src/panels/__tests__/fixtures/scratch-native-runner.ts authoring/lifecycle/performance cohorts with Find scenarios; fixed test code only, absent from VSIX.`, `Fixed Unicode/CRLF/prose/table/inline-mark/code/caption corpus plus1MiB dense1-character hits, long lines, zero-match and4096-byte query; no reduced source bound.`, `Measure query clock at last input/compositionend through painted count and current highlight after2RAFs, including75ms debounce/projection/worker; initial worker startup retained as cold cohort. Doc updates include100ms search-idle scheduling but typing acknowledgement clock remains unchanged. Warm navigation starts at explicit Enter/button through visible current match; lazy CodeMirror reveal separately reports its own complete clock and timeout.`, `Re-run affected S001/S002 native authoring/lifecycle and active-find full-bound timing for both versions; retain every failed/skipped/timeout attempt.`
- **smoke** — Audit actual artifact/rendering/package and case-level evidence before BUILD handoff.
  - Subjects: `Final acceptance evidence maps ac1-ac3 to current actual source/runtime/tool hashes with no skipped mandatory cases; S001/S002 historical evidence is labelled and production assets are offline additive and reversible.`
- **unit** — Adversarial renderer facade lifecycle and integration with the unchanged idle scheduler; fake ports test authority/ordering only.
  - Subjects: `Renderer retirement settles obsolete run without waiting for its CPU result and keeps lasttyping+300ms deadline; continuous typing starts no full proof or replacement worker.`, `Accepted ticket survives newer typing, cannot be replaced/forged/replayed, and exact canonical confirmation or explicit authorized revocation releases only its owner.`, `Fresh replacement verifies the real canonical base and latest draft independently; no unverified cache reuse, stale epoch/control publication or source mutation.`, `Constructor/readiness/error/messageerror/timeout/partial-cleanup/disposal races fail closed with draft retained and bounded worker/URL/listener ownership.`, `Failed accept control delivery cannot call state.authorize or apply source; retained-draft failure is visible. Accepted pin release validates queued actual canonical source/base before replay; stale old-base job cannot be rebound.`
  - Fixtures: `Proposed vscode-plugin/src/panels/__tests__/scratch-browser-validation.test.ts with fixed factory/port fakes, controlled promises and test-owned timers; no production scheduler/timer patch.`, `Extend vscode-plugin/src/panels/__tests__/scratch-idle-validation.test.ts and vscode-plugin/src/panels/__tests__/scratch-validation.test.ts only for real integration regressions: obsolete rejection afterstage, deadlinepreserved, nooverlap, initialreadyversusreplacementready, ready/error/result/finallyfromoldchild, repeatedrequestId/exactticketmismatch, pinbefore/duringtyping, same/changedcanonicalversion, malformedproof, runwhilepinnewestqueue, stalequeuedbase, revoke/conflict/deletion/timeout/startupdispose.`, `Assert fixed host client/factory behavior unchanged and no retirement option/Node-worker replacement introduced. Every created worker/listener/Blob cleaned once even iflisten/post/terminate throws.`
- **integration** — Real production configured workers and full codec evidence rather than fake cancellation success.
  - Subjects: `Use actual browser Worker with deterministic test-only long synchronous task to prove terminate prevents obsolete completion/publication; marker protocol absent from production bundle. Do not treat void terminate as a join.`, `Production worker actual cold rebuild full1MiB canonical base/currentdraft with all supported/adversarial syntax rejects unsafe changes, and accepted handoff confirmation permits next valid edit without stale proof.`, `Run original Find/native/source/action/recovery and saved-list suites against final runtime; no source/history/selection/Send mutation from search.`
  - Fixtures: `Extend existing vscode-plugin/src/panels/__tests__/scratch-candidate-workers.test.ts, vscode-plugin/src/panels/__tests__/scratch-idle-browser.test.ts and vscode-plugin/src/panels/__tests__/scratch-editor-production-browser.test.ts; use private browser/profile resources.`, `Test actual packaged fixed browser validator plus host worker proof independence. Native conflict, Save/Undo/Redo/autosave/lock/Send/deletion/reload/processinterruption must still use existing barriers; mandatory cases no skip.`
- **live** — Requalify scheduling repair rather than relaxing latency or reusing historical successes.
  - Subjects: `Both-version current-runtime full1MiB active-Find cohorts meet unchanged150ms median render and1500ms ordinaryp95/latest sustained/burst/resumed acknowledgements; all40samples/host, cold/slow/failed attempts retained.`, `Retain queryp95<=500ms, mountednavp95<=150ms andlazy<=2s for cold/warm/prose/code/caption/dense1044238matches/Unicode/4096bytequery/zero/coldreplacement while typing with real foreground focus.`
  - Fixtures: `Both supported floor/current VSCode on owned private Linux X11 displays, productionbundles, trusted physical keyboard and actual canonicalack clock. Serial fullcohorts; no userdesktopinput, reduced corpus, timer overrides, new percentile exclusions, extra timing grace or bestof retries.`, `Retain all25oldattempts and finalcurrent1681.2ms failure unchanged in docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-PERFORMANCE.json or preserveexact priorreport as referenced immutable snapshot beforeaddingreplacementqualification. Label diagnostic runs and skippedcases; include every postchangefailedattempt, rawsample, source/runtime/bundle/tool/corpus hashes, versions, timestamps and ownedcleanup.`, `New report records workercreation/startup/retirement and proofcontrol markers without note text to diagnose deadline; observer-only testinstrumentation excluded from VSIX and final latency path. No success claim until required gates pass on same final runtime.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Literal Unicode matching and PM projection preserve offsets, inline-mark adjacency, structural boundaries, caption scope and exact full counts.`, `Session worker epoch Doc identity query and navigation generations reject stale results; bounded pages windows envelope validation timeout Retry and disposal release owned resources.`, `Real production Milkdown/CodeMirror and owned-caption highlighting works on live unsaved text with locked/editable count wrap zero-match clear close and no source draft validation Send or undo changes.`, `Find query keyboard and IME preserve native field history S001 Save barrier click-only Send focus lifecycle and S002 saved-list/query/menu/deletion behavior.`, `Production browser CSP worker packaging host/webview typechecks and VSIX include the fixed find worker and exclude fixture instrumentation.`, `Supported-floor and current native VSCode on private Linux displays prove Ctrl/Cmd+F dispatch focus count navigation folded code locked/live drafts Escape IME/native form ownership Save Undo Redo recovery and no automatic Send.`, `Full1MiB adversarial/dense matches and code/prose/caption notes qualify cold/warm query-to-paint p95<=500ms and mounted-match navigation p95<=150ms; separately report lazy reveal<=2s with no omitted cold slow or failed samples.`, `Renderer retirement settles obsolete run without waiting for its CPU result and keeps lasttyping+300ms deadline; continuous typing starts no full proof or replacement worker.`, `Accepted ticket survives newer typing, cannot be replaced/forged/replayed, and exact canonical confirmation or explicit authorized revocation releases only its owner.`, `Fresh replacement verifies the real canonical base and latest draft independently; no unverified cache reuse, stale epoch/control publication or source mutation.`, `Constructor/readiness/error/messageerror/timeout/partial-cleanup/disposal races fail closed with draft retained and bounded worker/URL/listener ownership.`, `Both-version current-runtime full1MiB active-Find cohorts meet unchanged150ms median render and1500ms ordinaryp95/latest sustained/burst/resumed acknowledgements; all40samples/host, cold/slow/failed attempts retained.` |
| `ac2` | `Real folded/nested CodeMirror ranges and lazy offscreen views reveal the current match through public effects without source private-field or selection changes; unsupported precise highlight/reveal blocks rather than skips.`, `Supported-floor and current native VSCode on private Linux displays prove Ctrl/Cmd+F dispatch focus count navigation folded code locked/live drafts Escape IME/native form ownership Save Undo Redo recovery and no automatic Send.`, `Full1MiB adversarial/dense matches and code/prose/caption notes qualify cold/warm query-to-paint p95<=500ms and mounted-match navigation p95<=150ms; separately report lazy reveal<=2s with no omitted cold slow or failed samples.`, `Renderer retirement settles obsolete run without waiting for its CPU result and keeps lasttyping+300ms deadline; continuous typing starts no full proof or replacement worker.`, `Accepted ticket survives newer typing, cannot be replaced/forged/replayed, and exact canonical confirmation or explicit authorized revocation releases only its owner.`, `Fresh replacement verifies the real canonical base and latest draft independently; no unverified cache reuse, stale epoch/control publication or source mutation.`, `Constructor/readiness/error/messageerror/timeout/partial-cleanup/disposal races fail closed with draft retained and bounded worker/URL/listener ownership.`, `Both-version current-runtime full1MiB active-Find cohorts meet unchanged150ms median render and1500ms ordinaryp95/latest sustained/burst/resumed acknowledgements; all40samples/host, cold/slow/failed attempts retained.` |
| `ac3` | `Real production Milkdown/CodeMirror and owned-caption highlighting works on live unsaved text with locked/editable count wrap zero-match clear close and no source draft validation Send or undo changes.`, `Find query keyboard and IME preserve native field history S001 Save barrier click-only Send focus lifecycle and S002 saved-list/query/menu/deletion behavior.`, `Supported-floor and current native VSCode on private Linux displays prove Ctrl/Cmd+F dispatch focus count navigation folded code locked/live drafts Escape IME/native form ownership Save Undo Redo recovery and no automatic Send.`, `With Find active and repeated query/navigation at full1MiB retain S001<=150ms median trusted-keystroke-to-render and<=1500ms ordinary p95/latest burst sustained/resumed canonical acknowledgement including unchanged300ms idle; preserve pending Save/Undo/Redo/lock/Send and process-interruption recovery.`, `Renderer retirement settles obsolete run without waiting for its CPU result and keeps lasttyping+300ms deadline; continuous typing starts no full proof or replacement worker.`, `Accepted ticket survives newer typing, cannot be replaced/forged/replayed, and exact canonical confirmation or explicit authorized revocation releases only its owner.`, `Fresh replacement verifies the real canonical base and latest draft independently; no unverified cache reuse, stale epoch/control publication or source mutation.`, `Constructor/readiness/error/messageerror/timeout/partial-cleanup/disposal races fail closed with draft retained and bounded worker/URL/listener ownership.`, `Both-version current-runtime full1MiB active-Find cohorts meet unchanged150ms median render and1500ms ordinaryp95/latest sustained/burst/resumed acknowledgements; all40samples/host, cold/slow/failed attempts retained.` |

## 8. Migration

**State before:** Existing S003 Find tasks1-9passed and task10Find/floor timing passed, but current resumedcanonicalack1681.2ms failed; task11notstarted. Fresh analyzer/direct-source corroboration [[c10]] shows fixed renderer client discard revokes publication but active promise/CPU blocks next scheduler run. Approved HLD6 explicitly permits only this renderer scheduling repair. S001/S002 completed records remain historical; original Find design and fullbounds retained.

**State after:** Same native rich pane/live Find and unchanged host independent proof verification, with renderer-owned facade retiring only obsolete unaccepted child work and lazily rebuilding at latest eligible idle. Accepted child proof pinned, freshbasechecked, errorsretainstagedtext. No new public/shared/storage contract and no note migration. Latency remains an unproven design goal until bothhosts fullyrequalify.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Obtain separate human approval of this LLD revision against approvedHLD6, then revise the existing S003PLAN to authorize the narrow repair in existingtask10 without resettingtasks1-9/taskIDs/issues/tests/history or startingnewISSUE. Keep task11 pending. Do not treat prior PLANhash as permission for alteredLLD. — ↩ rollbackable
2. After PLANapproval, introduce renderer-only facade/interface adaptation, retaining fixedclient/hostengine behavior and fullFinddesign. Add authority/race/real-worker regressions. Carry current task10 presentation corrections into design: stable normal prose spans with DOMRange current overlay, skipredundantPMmetadata, source updates invalidate navigation identity while retaining lastpainted presentation and do not autoscroll; pointer/sourcefocus cancels pending code reveal. No rawsyntax/limits/workertrust change. — ↩ rollbackable
3. Run meaningful offline unit/integration/full-codec/productionbrowser and host/webview/backend typechecks, currentnative full15lifecycle roles on bothversions and40timingsamplesperhost plusFindfullcorpus. Inspect generatedLLDcompanions andpackagedVSIX. Preserve all earlier andnewattempts/hash evidence; keepgatefailed ifanymandatorycriterion fails. Native trialsserial/privateandcleanupowned. — ↩ rollbackable
4. Record task10 through insrc_build_step validate with unchanged1500ms/300ms/1MiB/2MiB criteria, retaining failedpriorrecord. Oncepassed, perform existingtask11package/source/evidenceaudit andcriticalself-review, then present finalBUILDforhumanapproval. Automated review endpoints remainunavailable; no unrecorded waiver orautoapproval. — ↩ rollbackable
5. Rollback via compatible extension/source revert after normal draft drain/recovery protection; native canonical Markdown and persistedrecovery unchanged, no migration/backfill. Retain originaltask10failure asblocking; reverting doesnotqualifyperformance. ExistingFindquery state remains ephemeral. — ↩ rollbackable

**Backward compat:** No public/daemon IPC API or persistent schema is added or changed; no minimum daemon increase. Plain note bytes/sc1/sc3/native document/recovery semantics are retained. Within the rich scratchpad pane, Ctrl/Cmd+F deliberately becomes whole-note Find including code rather than a code-block-local bar; unrelated editors/forms retain their ownership. Text-editor fallback continues to use VS Code's own Find. No heading-folding, replace, source-only metadata matching, note attachments or shared search contract is introduced. Scheduling adds only a private structural renderer interface/facade; existing factory name/call operations retained, independent host client and private proof wire version2 unchanged. No daemon minimum increase or release gate for deprecated IDE fork.

## 9. Alternatives considered

### 9.1 a1: Renderer-owned replaceable validator facade — **CHOSEN**

Keep fixed proof client/host executor and wrap only browser worker ownership.

Preserve the full Find design. A private browser facade implements the current validator operations and owns one fixed ScratchValidationClient at a time. Typing may dispose an obsolete unaccepted active child and leave replacement lazy until eligible run(); accepted tickets pin their child until exact confirmation/explicit existing revocation. Fresh child epoch and full base verification; no new IPC/storage.

### 9.2 a2: Optional restart ownership inside shared client

Add renderer-only restart factory to the shared client state machine.

Preserve Find and engine messages but extend ScratchValidationClient with mutable executor generations and optional renderer factory. Fixed host construction opts out; accepted handoffs forbid restart and replacements reverify canonical base. Shared client owns readiness and old callbacks across generations.

**Rejected because:** Shared-client restart mutates proof lifecycle also used by host; renderer facade satisfiesac1-ac3 with a smaller regression boundary.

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
