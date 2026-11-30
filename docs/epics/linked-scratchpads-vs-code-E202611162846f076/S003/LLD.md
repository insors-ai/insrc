<!-- insrc:artifact LLD-2846f076fd5f785f-s3 -->

# LLD: STORY-2846f076fd5f785f-s3 — Find in note (in-pad search)

## Summary

**Epic:** `linked-scratchpads-vs-code`
**HLD base run:** `wf-1795803141296-eodyo2`
**HLD effective hash:** `6a3ff5cbf2ff...`
**Tracker:** [insors-ai/insrc#420](https://github.com/insors-ai/insrc/issues/420)

S003 adds Find inside the existing scratchpad pane: Ctrl/Cmd+F opens a small bar with literal query, current/total count, previous/next and close. It searches the live rendered note text, including unsaved prose and code, works while locked, and reveals a matching folded code region without editing the note or sending anything to chat. Search is pane-local and separate from S002 saved-note search; full-bound responsiveness and native keyboard behavior must be qualified before build acceptance.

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

S001 is completed (24 tasks,42 named tests recorded) and owns the Milkdown/Crepe TextDocument editor, sc1 identity, live renderer drafts, exact-version admission, durable recovery, lock, explicit selection Send and native Save/Undo/Redo. It admits full1MiB notes/2MiB messages, stages typing immediately, performs independent configured/host validation after300ms idle, and retains accepted150ms median render/1500ms canonical-ack budgets. S003 must use live renderer document identity without serializing or flushing merely to search, introducing docChanged transactions, touching recovery or changing undo/save authority. S002 is completed (16 tasks,36 named tests), owns saved-only whole-corpus list search/ten-recents/twenty-cards and its private daemon projection, generation fences and guarded deletion. Its cross-story fixes keep menu readiness outside awaited mutation reconciliation and refuse over-bound New source before filesystem operations. S003 must not call the saved index, reopen the mutation queue or change those native/source bounds. S001/S002 prior native/timing evidence and known historical failures are not fresh evidence of S003; new browser/native and active-find performance qualification is required. No change to shared contract ownership or persistence is proposed.

**Sources:**
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/LLD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/BUILD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/TESTS.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/LLD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/BUILD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/TESTS.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/CROSS-STORY-FIX-QUALIFICATION.json

## 2. HLD context

> See **HLD-2846f076fd5f785f** § 2. Framework summary

**Rollout phase:** Phase B2 — List, find, dated entries, lifecycle

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Milkdown + Crepe hosted in one VS Code CustomTextEditorProvider pane is private to s1. It owns rendering/editing, per-pane lock/pencil controls, explicit selection Send popup, versioned transaction/document synchronization, local asset packaging and TextDocument lifecycle integration. It preserves the .md file and sc1 identity, replaces the old textarea/save protocol atomically and retains browse/new/delete/send/list-refresh behavior. Locked mode keeps selection and Send available; a custom tooltip may be needed because default formatting toolbars can hide when read-only. No s8 attachments, s7 metadata persistence, backlinks or search ranking are implemented here. — owns `sc1`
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
- Count and navigation are for the current immutable renderer PM document, not state.snapshot/host or saved file. On each docChanged transaction including external replacement/undo/redo: immediately invalidate count/highlights, disable navigation, map the previous active anchor when possible and schedule current scan. Metadata/selection-only transactions do not rescan. Closing/disposing invalidates pending results and removes worker/highlight/DOM listeners.
- API signatures and host bridge remain unchanged. Planned implementation modules are explicitly proposed: vscode-plugin/src/panels/scratch-find.ts (model/projection/client), vscode-plugin/src/panels/scratch-find-view.ts (PM/CM presentation), vscode-plugin/src/panels/scratch-find-worker.ts (fixed literal scan). Existing vscode-plugin/src/panels/scratch-editor-webview.ts owns integration; existing CSS/HTML/esbuild packaging carries local assets only.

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

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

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

**Invariants to preserve**

- S001 live state, native TextDocument/undo/save authority, independent300ms-idle validation, recovery and no initialization write remain intact. The s1 analyzer and direct observer reads establish that view-only/docChanged=false transactions bypass draft capture. [[c2]]
- Find never posts a new host bridge message, requests native write/admission, calls the daemon saved index or lets a query become chat input. Existing actual-selection/click-only Send is preserved (s1 analyzer plus keyboard/selection source verification). [[c3]]
- S002 saved-only list search, current-query focus, generation fence, local guarded deletion and both cross-story fixes remain untouched; completed build and qualification records are historical evidence, not a claim of fresh S003 execution. [[c4]]
- Supported1MiB notes/2MiB host messages,150ms median keystroke-to-render and1500ms canonical-ack criteria remain unchanged; active-find loading must not reintroduce synchronous full-document validation on every keystroke. [[c5]]
- Pinned7.23.0 public PM/CM integration and actual existing CM folded ranges must be verified by production browser/native tests; vendor private fields and unrelated settings details elements are not supported seams. [[c6]]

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

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Literal Unicode matching and PM projection preserve offsets, inline-mark adjacency, structural boundaries, caption scope and exact full counts.`, `Session worker epoch Doc identity query and navigation generations reject stale results; bounded pages windows envelope validation timeout Retry and disposal release owned resources.`, `Real production Milkdown/CodeMirror and owned-caption highlighting works on live unsaved text with locked/editable count wrap zero-match clear close and no source draft validation Send or undo changes.`, `Find query keyboard and IME preserve native field history S001 Save barrier click-only Send focus lifecycle and S002 saved-list/query/menu/deletion behavior.`, `Production browser CSP worker packaging host/webview typechecks and VSIX include the fixed find worker and exclude fixture instrumentation.`, `Supported-floor and current native VSCode on private Linux displays prove Ctrl/Cmd+F dispatch focus count navigation folded code locked/live drafts Escape IME/native form ownership Save Undo Redo recovery and no automatic Send.`, `Full1MiB adversarial/dense matches and code/prose/caption notes qualify cold/warm query-to-paint p95<=500ms and mounted-match navigation p95<=150ms; separately report lazy reveal<=2s with no omitted cold slow or failed samples.` |
| `ac2` | `Real folded/nested CodeMirror ranges and lazy offscreen views reveal the current match through public effects without source private-field or selection changes; unsupported precise highlight/reveal blocks rather than skips.`, `Supported-floor and current native VSCode on private Linux displays prove Ctrl/Cmd+F dispatch focus count navigation folded code locked/live drafts Escape IME/native form ownership Save Undo Redo recovery and no automatic Send.`, `Full1MiB adversarial/dense matches and code/prose/caption notes qualify cold/warm query-to-paint p95<=500ms and mounted-match navigation p95<=150ms; separately report lazy reveal<=2s with no omitted cold slow or failed samples.` |
| `ac3` | `Real production Milkdown/CodeMirror and owned-caption highlighting works on live unsaved text with locked/editable count wrap zero-match clear close and no source draft validation Send or undo changes.`, `Find query keyboard and IME preserve native field history S001 Save barrier click-only Send focus lifecycle and S002 saved-list/query/menu/deletion behavior.`, `Supported-floor and current native VSCode on private Linux displays prove Ctrl/Cmd+F dispatch focus count navigation folded code locked/live drafts Escape IME/native form ownership Save Undo Redo recovery and no automatic Send.`, `With Find active and repeated query/navigation at full1MiB retain S001<=150ms median trusted-keystroke-to-render and<=1500ms ordinary p95/latest burst sustained/resumed canonical acknowledgement including unchanged300ms idle; preserve pending Save/Undo/Redo/lock/Send and process-interruption recovery.` |

## 8. Migration

**State before:** Completed S001/S002 renderer/controller/observer and saved-index boundaries are grounded by s1 analyzer/direct source checks [[c2]][[c3]][[c4]]. The rich pane has no local whole-note Find UI; its inner CodeMirror basicSetup already carries block-local search/folding and opaque/lazy nodeviews [[c6]]. Source is plain .md with unchanged1MiB admission, durable native recovery and explicit selection Send. S002's search is saved-only and cannot answer live-note find.

**State after:** The same rich pane gains ephemeral Find and a private fixed scan worker. Ctrl/Cmd+F inside note/CM routes to whole-note Find rather than block-local CM/browser Find. PM/CM decorations, code unfold/scroll and caption overlays are view-only; no saved-note index, shared contract, source/recovery schema, note identity or host bridge changes. The selected rendered-text draft scope and proposed latency targets are visible for human LLD review; no implementation/qualification is claimed at design time.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Qualify pinned public PM/CM integration seams first: exact owner CM discovery, effect-only folded reveal, viewport highlighting, caption precise fallback and locked-mode keyboard routing using existing real-editor fixtures. If pinned public APIs cannot provide mandatory behavior, stop for a design correction rather than vendor private-field access or a skipped acceptance. — ↩ rollbackable
2. Introduce proposed pane-local model/projection, fixed worker entrypoint and independent bounded private messages. Reuse existing trusted packaged browser-worker/CSP pattern, embed no note/query in HTML, keep connect-src none and unchanged host protocol. Declare directly used CodeMirror public packages at the already-installed exact versions and prove one compatible deduped runtime in lockfile instead of relying on accidental transitive hoisting; no framework upgrade. — ↩ rollbackable
3. Wire Find into existing ScratchEditorPane before editor create, add toolbar/bar and local themed styles, and install public CM extensions. Preserve native form-control history, Save barrier, lock, recovery, selected-text Send and all source admission invariants. No note rewriting, migration queue or backfill. — ↩ rollbackable
4. Run unit, production browser, packaging, affected S001/S002 integration and both-version native/full1MiB active-Find performance gates. Inspect generated UX/sequence companions and retain source/runtime/tool hashes plus failures. Obtain human LLD/PLAN and final BUILD approvals through existing workflow gates before completion. — ↩ rollbackable
5. Rollback by reverting S003 extension assets/modules/dependency declarations to the prior compatible extension; ordinary .md and recovery records remain untouched and older daemon works unchanged. Open query/results are intentionally ephemeral and are lost on pane close/reload/rollback. — ↩ rollbackable

**Backward compat:** No public/daemon IPC API or persistent schema is added or changed; no minimum daemon increase. Plain note bytes/sc1/sc3/native document/recovery semantics are retained. Within the rich scratchpad pane, Ctrl/Cmd+F deliberately becomes whole-note Find including code rather than a code-block-local bar; unrelated editors/forms retain their ownership. Text-editor fallback continues to use VS Code's own Find. No heading-folding, replace, source-only metadata matching, note attachments or shared search contract is introduced.

## 9. Alternatives considered

### 9.1 a1: Pane-local projection with a bounded search worker — **CHOSEN**

A view-only find controller projects the live PM document, scans literal text off-thread, and renders PM/CodeMirror highlights without document edits.

Keep query/current match/results private to each ScratchEditorPane. A proposed PM plugin captures exact immutable document identity and builds a mapped visible-text projection in short yielding slices; one fixed bundled browser worker per open find session scans escaped literal Unicode case-insensitive text and returns bounded typed ranges/count for the latest generation. PM decorations and a public CodeMirror extension display highlights; navigation unfolds matching existing CodeMirror folds and scrolls without changing selections. No daemon/file/host bridge or persisted metadata. Rendered text including code is the current draft assumption pending the requested user preference; source-only Markdown syntax/URLs/paths are excluded.

### 9.2 a2: Pane-local cooperative projection and scan

Use the same view-only model and PM/CodeMirror rendering with an incrementally yielding main-thread matcher instead of a worker.

Capture live PM document/generation, project rendered text and incrementally scan a literal query using an explicitly resumable linear matcher. Yield within each4ms work slice, restart on supersession and render only current results. Reuse PM decorations and public CodeMirror folding/extension APIs. Query state is pane-private and ephemeral with no new worker, bridge, daemon or storage surface. This alternative must satisfy identical full1MiB and typing budgets, not substitute an uninterruptible full-document indexOf/regex scan on each keystroke.

**Rejected because:** Same local view model meets folded/live/locked semantics but a resumable Unicode main-thread matcher shares renderer/validation scheduling. Smaller asset surface does not outweigh scan isolation and preserved full-bound typing; the worker alternative is chosen with explicit qualification gates.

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
