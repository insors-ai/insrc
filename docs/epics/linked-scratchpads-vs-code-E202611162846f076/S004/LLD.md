<!-- insrc:artifact LLD-2846f076fd5f785f-s4 -->

# LLD: STORY-2846f076fd5f785f-s4 — Dated entries in pads

## Summary

**Epic:** `linked-scratchpads-vs-code`
**HLD base run:** `wf-1796052607854-u9l65y`
**HLD effective hash:** `1fae0a716ee6...`
**Tracker:** [insors-ai/insrc#432](https://github.com/insors-ai/insrc/issues/432)

Scratchpads gain dated entry blocks grouped into collapsible days, newest first, with entry counts and an Undated section for legacy content. Editing or appending within a block keeps its original creation timestamp and original day, even after a time-zone change. A single edit icon at the bottom explicitly creates a new block at the top of its day and focuses its body; ordinary typing never creates another block.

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

**Stories covered:** `s1`, `s2`, `s3`

Epic impact: S001 completed BUILD69(24/24 tasks passed) owns Milkdown single pane, native .md TextDocument, proof/intent/base/version checks, native Undo/Redo/Save/autosave,300ms idle validation,1MiB source/2MiB bridge, lock/pencil, explicit click-only Send and full draft/recovery/conflict safeguards. S004 touches note content/rendering and must compose with these owners; no rewrite-on-open, weakened fidelity or independent document. S002 completed BUILD47(16/16 passed) owns saved-only daemon index/list, complete title/body relevance, visible128-char titles,3-line previews,20-list/10-menu caps and deletion safety; entry creation never creates a new note identity or indexes unsaved content. Date syntax affects previews/search and requires regression checks; sc3/daemon metadata ownership stays unchanged. S003 completed BUILD24 by explicit human override: t1-t9 passed,t10/t11 failed, original133 Find rows passed but corrected floor ordinary typing p95ack1991.5ms>1500ms, resumed1829.6ms>1500ms; median render108.85ms passed, corrected current qualification withheld. Full match counts, immutable live PM mapping, bounded workers, anchor handling, folded/lazy code/captions and reveal remain; collapsed day sections must integrate with these, never skip hidden matches or reorder DOM independently of source mapping. Preserve original exceptions including historical task11 ordering; deferred validation-outcome retrieval ISSUE remains separate. Earlier passing timings are superseded for corrected harness and do not establish a passing baseline. HLD references to still-open task10 are historical relative to completed lifecycle/override. Stay outside S005 links, S006 backlinks, S007 durable identity/archive/repo metadata, S008 context attachments, S009 promotion and S010 tags/templates.

**Sources:**
- .insrc/artifacts/BUILD-2846f076fd5f785f-s1.json
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/LLD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/TESTS.md
- .insrc/artifacts/BUILD-2846f076fd5f785f-s2.json
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/LLD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/TESTS.md
- .insrc/artifacts/BUILD-2846f076fd5f785f-s3.json
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/TESTS.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-FINAL-ACCEPTANCE.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/diagnostic-focus-complete/human-override.json

## 2. HLD context

> See **HLD-2846f076fd5f785f** § 2. Framework summary

**Rollout phase:** Phase B2 — List, find, dated entries, lifecycle

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Milkdown + Crepe hosted in one VS Code CustomTextEditorProvider pane is private to s1. It owns rendering/editing, per-pane lock/pencil controls, explicit selection Send popup, versioned transaction/document synchronization, local asset packaging and TextDocument lifecycle integration. It preserves the .md file and sc1 identity, replaces the old textarea/save protocol atomically and retains browse/new/delete/send/list-refresh behavior. Locked mode keeps selection and Send available; a custom tooltip may be needed because default formatting toolbars can hide when read-only. No s8 attachments, s7 metadata persistence, backlinks or search ranking are implemented here. Scheduling compatibility repair: S003's existing open task10 may repair obsolete, unaccepted configured-renderer validation scheduling in the reused S001 pane modules. This is not an ownership transfer: S001 retains sc1, rendering/editing, the validator proof lifecycle and all native TextDocument/recovery/action authority; the independent native host verifier and its document-owned executor are unchanged. The detailed S003 LLD must specify safe retirement, readiness, epoch fencing, accepted-handoff protection and failure handling before implementation. No shared contract, public IPC, storage representation or additional feature surface is introduced. [[c44]] [[c45]] Under this revision, still-open S003 task10 may also repair the shared configured serializer for the confirmed ordinary text-edge whitespace loss: represent otherwise discarded spaces with standard Markdown character references so accepted drafts reparse to the exact intended text and marks. S001 retains codec ownership. Use one shared configuration for live editor and configured worker; keep fixed engine/client class/host source verifier, exact intent equality and source-span checks intact. Do not trim intent or silently relocate marks, patch vendor internals, rewrite notes on open or alter source/protocol/storage/schema/identity contracts. No blanket normalization or entity substitution inside code, destinations or raw protected syntax. Unsupported shapes stay refused with original and copyable draft retained. Any encoded expansion is subject to the existing final1MiB note/2MiB message bounds, with no truncation or bound waiver. Detailed LLD must define precise coverage, escaping, mark/Unicode/CRLF/code/caption and hostile-input parity checks; prototype success is not build qualification. [[c49]] [[c50]] [[c51]] — owns `sc1`
- `s2`: The chat-menu cap-10 rendering, the list panel's cap-20/3-line-preview/delete UI, and the relevance-ranking algorithm itself (title-first, tie-break via sc1's stableId) are private to s2; sc3 exposes only the read-model shape (title/preview/mtime), not the ranking logic. — owns `sc3`
- `s3`: Find-in-note's match highlighting, wraparound navigation, and collapsed-section reveal operate entirely on the open editor's live text buffer — no cross-story data or contract is produced or consumed. For the still-open task10 only, S003 may implement and qualify the explicitly permitted scheduling and lossless serializer compatibility repairs in reused S001 renderer internals described in the S001 boundary. It does not take ownership of those internals, alter source/proof authority or add a new shared/public contract. Existing tasks1-9 and completed-story records remain historical evidence; the repair needs approved detailed design and full current-runtime requalification. [[c46]] Under this revision, still-open S003 task10 may also repair the shared configured serializer for the confirmed ordinary text-edge whitespace loss: represent otherwise discarded spaces with standard Markdown character references so accepted drafts reparse to the exact intended text and marks. S001 retains codec ownership. Use one shared configuration for live editor and configured worker; keep fixed engine/client class/host source verifier, exact intent equality and source-span checks intact. Do not trim intent or silently relocate marks, patch vendor internals, rewrite notes on open or alter source/protocol/storage/schema/identity contracts. No blanket normalization or entity substitution inside code, destinations or raw protected syntax. Unsupported shapes stay refused with original and copyable draft retained. Any encoded expansion is subject to the existing final1MiB note/2MiB message bounds, with no truncation or bound waiver. Detailed LLD must define precise coverage, escaping, mark/Unicode/CRLF/code/caption and hostile-input parity checks; prototype success is not build qualification. [[c49]] [[c50]] [[c51]]
- `s5`: The link-target picker UI and the qualified-target Markdown syntax (percent-encoded target segments, versioned, per the HLD's resolved open question) are private to s5; sc2 exposes only the resolved-reference and backlink-query shape s6 consumes, not the authoring UI or syntax. — owns `sc2`
- `s6`: The backlink view's grouping-by-source-note rendering, on the pad and on file/symbol surfaces, is private UI; no story is downstream of s6 in the Epic's graph, so it exposes no further contract.
- `s7`: The archive/restore state machine, the permanent-delete confirmation flow, and the decision of where stable ID/repo-association/archive-state are actually persisted are private to s7; it extends sc1's bare ScratchpadRef with lifecycle state but does not re-expose that lifecycle representation as a further contract, since s8/s9/s10 only need sc1's identity.
- `s8`: The attach-to-turn picker UI, the removable-preview rendering, and revision-pinning for a queued turn are private to s8; it consumes sc1 to cite the note and exposes no further contract, since only s9 depends on s8 and s9's own need (provenance link) is satisfied by sc1 directly.
- `s9`: The promote-to-draft action's brainstorm/ISSUE routing and idempotent-retry handling are private to s9; no story is downstream of s9 in the Epic's graph.
- `s10`: The tag-filter UI and starter-template catalog are private to s10; it extends sc3's list read-model with the tags field but no story is downstream of s10 in the Epic's graph.

## 3. Contract details

**Surface level:** internal

## 4. Data model changes

### 4.1 `Dated-entry Markdown convention v1 (proposed note-local representation)` — new

Use existing standard Markdown heading nodes, not HTML comments/front matter/custom schema/sidecar. Exact top-level H2 plain-text `YYYY-MM-DD` opens a day, exact top-level H3 plain-text `YYYY-MM-DDTHH:mm:ss.SSS±HH:MM` starts an entry and ends at the next recognized entry/day/Undated heading or EOF. `## Undated` opens the final legacy section. Optional initial H1 is the existing note title, outside entries. Literal source example: `# Investigation\n\n## 2026-12-01\n\n### 2026-12-01T20:15:00.000+05:30\n\nNew entry text.\n\n## Undated\n\nOriginal note content.\n`. Recognize only direct document-child headings with exactly one unmarked text child and exact depth/grammar; nested headings, links/formatting, quoted examples and fenced/inline code are never metadata. Calendar date validation must reject overflow dates, invalid leap days, times, offsets and leap seconds; offsets limited to ±14:00 with minutes00 at14. Require each entry local date prefix to equal its containing day. No Date.parse normalization or ambient-timezone reinterpretation. Creation captures real current local fields and offset once at actual insertion, including DST, with millisecond precision; never derive creation from mtime or edit time. Display the exact readable day and timestamp text, including stored numeric offset, with typography only; no hidden/private tokens or replacement search text. No persisted stable-entry ID is introduced; duplicate timestamps are allowed and tie by source position, not deduplicated. Exact reserved headings outside a valid structure are diagnostics, never silently reclassified as new entries. Markers are ordinary Markdown content interpreted by S004, with no change to note identity/public IPC/proof schemas. The source convention uses readable standard headings `## YYYY-MM-DD`, `### YYYY-MM-DDTHH:mm:ss.SSS±HH:MM` and `## Undated`; Keep canonical timestamp text visibly present and searchable in its ordinary heading, so existing PM text->Find mappings remain exact. Decorative day-toggle/count controls outside heading content supplement these headings; they never replace their searchable text. Opt in to dated interpretation only if a document contains at least one direct-child valid complete day+entry pair. Without any complete pair, a legacy note remains wholly Undated, including ordinary date-looking headings. With a pair, validate the whole dated structure and refuse grouping on any stray/malformed/duplicate/out-of-order structural heading. Marker-looking content inside Undated is always legacy content and never parsed for entries. Exact reserved date headings inside a dated entry are structural by convention; users represent examples as fenced/quoted/inline code. Unknown arbitrary headings remain ordinary entry body.

**Call sites:**
- `vscode-plugin/src/panels/scratch-editor-webview.ts`
- `vscode-plugin/src/panels/scratch-markdown-codec.ts`
- `vscode-plugin/src/panels/scratch-markdown.ts`

### 4.2 `Per-pane entry/day projection (proposed ephemeral model)` — new

Ownership: one existing pane owns one projection of its current immutable PM Doc; projection contains0..N contiguous day ranges, each owns1..N entry ranges, plus0..1 Undated range and optional title. Entry->day ownership is exact and singular. Preserve all existing body nodes and their source order. Canonical authored sections have unique dates descending; entries inside a day have stored instant descending with equal instants retaining source order; local-date buckets remain original creation date, independent of viewing zone. No sorted secondary editable DOM or detached duplicate editors. On plain legacy notes, render all content after optional initial H1 under a virtual Undated header without source mutation; treat legacy body as one undated entry, count1 when nonempty,0 when empty. Literal/invalid reserved headings in otherwise legacy notes require visible diagnostic; do not guess boundaries. A fully valid dated source must have no stray non-title nodes outside recognized day/Undated ranges; no empty day, duplicate/out-of-order day, orphan entry, date mismatch, dated blocks after Undated. Noncanonical external source keeps its original source-order rich content in the same pane, with 'Dated sections need repair in the text editor' and no falsely grouped/hidden content; disable dated creation until repaired, preserve existing lock/Find/Send/source-admission behavior. Ordinary body edits preserve stored timestamp/day and block identity through PM transaction mapping; no new entry on typing, Enter, day rollover, mtime update or zone change. Stamps/day headers are view-only noneditable labels in the rich editor, retaining ordinary heading nodes in the document. Existing mapped marker text cannot be partially modified/merged by body edits; private transaction validation rejects such edits atomically with an actionable message. Whole-entry/whole-document deletion and genuine history inverse restoration are supported, remove now-empty day heading in the same explicit transaction where needed, and must be qualified with native Undo/Redo; external canonical snapshots remain source-authoritative, not filtered as local edits. Projection readiness is stamped by exact current Doc identity. On source change, immediately remove any old hidden-range decorations before asynchronous rebuild; creation and toggles are disabled while the current projection is pending. Publish counts/hiding only for the complete current generation, never partial/stale data. Retain only surviving user collapse preferences; do not restore hiding over a currently active editable caret/NodeSelection/noncollapsed selection/composition. An inert bookmark in an unfocused/locked editor is not an active typing caret. A day-count change is not a source edit.

**Call sites:**
- `vscode-plugin/src/panels/scratch-editor-webview.ts`
- `vscode-plugin/src/panels/scratch-markdown-milkdown.ts`
- `vscode-plugin/src/panels/scratch-find-view.ts`

### 4.3 `Explicit bottom edit action (proposed pane-local state)` — new

Exactly one normal focusable button after the note content, at the bottom of the same pane, accessible name/title 'New dated entry', pencil glyph, Enter/Space support; no auto insertion on selection or typing, no second reading view. On activation suppress stale selection Send capture and reject duplicate in-flight clicks; use existing lock transition to unlock if necessary, then existing pending-action flush barrier, and recheck pane/session/disposal/conflict/deletion/IME/current Doc and native admission. Only after those checks capture one creation timestamp and prepare one immutable PM transaction. Insert the new entry before older entries in the correct original-local-date group, create the group in descending order if absent, keeping note H1 first. Normally this is the top of the note, as user confirmed; a real clock moving backward inserts into its correct older group rather than inventing a newer date. Same-day multiple offsets use captured instants for entry ordering; timestamps never rewrite existing blocks. For legacy conversion, only upon this explicit action insert day/entry plus an Undated heading before original body (when nonempty), preserving original nodes/order; no content copy, date inference or silent migration. One creation/legacy-conversion operation is one isolated Undo history event with no automatic disk Save or chat Send. Focus empty body, expand target day, scroll into view, keep edit mode after success; rejection before dispatch creates no block, post-dispatch validation failure retains complete draft through current recovery path without issuing a second insertion. Disable while pending creation/composition/failed/conflicted/deleting/unsupported source; native external changes while awaiting flush invalidate proposal rather than rebasing it implicitly. Reset only after canonical confirmation/refusal and preserve explicit Retry semantics. Shared source1MiB/final serialization and2MiB message bounds apply to marker overhead; refuse without clipping.

**Call sites:**
- `vscode-plugin/src/panels/scratch-editor-webview.ts`
- `vscode-plugin/src/panels/scratch-markdown-milkdown.ts`
- `vscode-plugin/src/panels/scratch-markdown.ts`
- `vscode-plugin/src/chat/scratch-store.ts`

### 4.4 `Day collapse and live Find integration (proposed private presentation)` — new

Day header is one keyboard-operable button with friendly full date, entry count, aria-expanded and accurate accessible description; show Undated last. Use public PM view/decorations/heading views to hide each collapsed contiguous body range, not transform/source nodes or independently move DOM; retain one real editor and its native source mappings. Collapse state belongs to that pane only, keyed by valid day string plus mapped ownership; not source, backup, DB, note metadata or browser shared state. Initially expand all days, preserve surviving day toggles through body edits and canonical echoes; clear on disposal, document replacement or invalid structure. Reject collapse that would hide active editable caret/NodeSelection, noncollapsed selection or active IME; keep focus/header visible with a status message rather than changing native selection. Collapse itself has no doc-changing steps, selection mutation, history entry, pending draft/proof or save. Hidden content must be unreachable for pointer/keyboard editing and excluded from Send selection; source guards atomically refuse edits crossing a collapsed hidden range to prevent unseen deletion. Keep full PM content for Find including collapsed entries. Before prose/caption/code reveal, a private day adapter checks exact current Doc/session/request and live canReveal authority, expands only target containing day with a metadata-only presentation update, waits bounded layout then rechecks all identities before existing reveal path. Expansion precedes lazy CodeMirror mount/unfold and coordinate reads; reveal2s deadline covers whole chain. Stale/revoked/canceled navigation never expands/scrolls; passive highlights never expand. Fold changes invalidate visible windows without rescanning unchanged text or changing full counts; preserve original code folded gaps and precise viewport windows. Canonical day and full timestamp heading text remains visibly present and searchable unchanged; generated toggle/count controls are outside editable/searchable document text. Do not substitute friendly text in document node DOM or change Find projection semantics. Styling may improve readability; no insrc-* metadata tokens appear. Full body search unchanged.

**Call sites:**
- `vscode-plugin/src/panels/scratch-editor-webview.ts`
- `vscode-plugin/src/panels/scratch-find-view.ts`
- `vscode-plugin/src/panels/scratch-find-code.ts`

### 4.5 `Source authority, resource bounds and saved list compatibility` — invariant-change

No daemon tool/IPC/schema/persistence/registration changes and no DB access from plugin. Existing same configured codec, fixed independent native grammar verifier, exact intent/span/roundtrip checks, source versions/digests, accepted handoffs,300ms idle scheduling, full draft retention/native TextDocument Save/Undo/Redo/autosave and normal conflict lifecycle remain authoritative. Adding standard heading nodes cannot exempt markers/body from verification or silently normalize whitespace. Group computation consumes existing immutable PM Doc, never reparses full Markdown per keystroke; update maps/affected ranges with bounded<=4ms yielding scans and generation cancellation, defer full rebuild beyond active typing rather than blocking input. Enforce original1MiB final source and2MiB bridge; no new arbitrary entry-count cap/truncation. S002 reads exact saved bytes, title H1 remains first, generated date headings are ordinary saved body content under unchanged preview/search semantics; no special suppression or index format change. S003 current floor typing p95ack1991.5ms/resumed1829.6ms exceed1500ms and corrected current target withheld; do not turn old override into S004 pass, retune budget or claim old passes current. Require both-host current-runtime full-bound safety/Find/typing/package checks and expose inherited failures separately before human acceptance.

**Call sites:**
- `vscode-plugin/src/panels/scratch-editor-webview.ts`
- `vscode-plugin/src/panels/scratch-markdown-milkdown.ts`
- `vscode-plugin/src/panels/scratch-markdown-codec.ts`
- `vscode-plugin/src/panels/scratch-markdown.ts`
- `vscode-plugin/src/panels/scratch-find-view.ts`
- `vscode-plugin/src/chat/scratch-host.ts`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Error paths

**Error cases**

- **Malformed or noncanonical structured source** (recoverable)
  - Detection: After a valid direct-child day+entry pair opts in, bounded projection checks heading depth/plain-text grammar, valid Gregorian date/time/offset, matching entry local day, unique descending day order, descending instants/source-stable ties, nonempty days, proper entry containment and final Undated placement.
  - Response: Keep exact source and original source-order content in the same pane; clear all collapse hiding and entry UI assumptions, show dated-sections repair diagnostic, disable New dated entry. Existing Find/Send/lock and source-admitted body editing remain; existing Open in text editor is the repair path. No automatic repair, sorting or conversion on open.
  - User impact: No content disappears or acquires a guessed date. User can repair source explicitly.
- **Source or lifecycle changes during New entry** (recoverable)
  - Detection: Compare captured pane/session, immutable Doc reference, canonical version/digest and creation token after each awaited unlock/flush and immediately before dispatch; inspect conflict/deletion/disposal/IME/admission eligibility.
  - Response: Abort before dispatch with no inserted block. A post-dispatch source verification failure retains the complete draft through current recovery safeguards; do not insert a second block on late acknowledgement or blind Retry. Existing native confirmation determines source application.
  - User impact: User receives a retry/status message or retained-draft recovery; no stale overwrite or duplicate entry.
- **Date marker overhead exceeds existing supported bounds** (recoverable)
  - Detection: Check final candidate serialization through existing1MiB source admission and2MiB bridge validation, including day/entry/Undated headings, Unicode and escaping.
  - Response: Atomically refuse without truncating source/body/timestamp, partial publication or filesystem write. Existing draft preservation covers a late serialization refusal.
  - User impact: Note is retained; user can shorten it before creating an entry.
- **Keyboard edit crosses hidden day or partially modifies existing structural timestamp** (recoverable)
  - Detection: Inspect proposed PM transaction mappings/ranges against current projection before accepting a local source-changing transaction; detect hidden overlaps, mapped marker mutation or boundary merge, distinguish whole-entry/document deletion and trusted history inverse.
  - Response: Refuse the complete local transaction before staging, preserve visible source/caret/draft and say expand the day or use the text editor for structural changes. Whole-entry deletion may remove empty day in same isolated event; prove Undo/Redo restores exact source. Never exempt a change from source verification.
  - User impact: No unseen text is deleted and ordinary body edits keep original timestamps.
- **Stale or failed Find day expansion** (recoverable)
  - Detection: Recheck exact Doc/session/current request and live reveal authorization before metadata expansion, after layout and before existing prose/caption/CM reveal; one shared2s deadline and stable target containment.
  - Response: Drop canceled/stale work without expansion/scroll/focus; actual failure reports Find unavailable/reveal failure using existing path. Full count does not become zero. No source, selection or history mutation and no implicit Send.
  - User impact: User can retry navigation; note content and lock remain intact.
- **Projection or public view integration fails** (recoverable)
  - Detection: Generation/Doc mismatch, projection task exception, missing owned view, inconsistent hidden range, unsupported rich-source admission or public-API browser/native gate failure.
  - Response: Clear hidden styles and controls safely, keep source-order content visible, cancel only S004 work and disable creation until valid. Retain original editor fallback/recovery and all source checks. If supported public integration cannot preserve original editing/Find contracts, stop build for design revision rather than patching vendor/private internals.
  - User impact: Readable source content remains available; no misleading grouped success.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Append to old entry after midnight or after time-zone/DST change | Only that existing body changes; stored date/time/offset and original-day group remain. No new block appears. |
| Click bottom icon on locked pad | Use normal existing unlock handshake, flush current accepted draft, revalidate current state, capture timestamp, insert one isolated entry, expand proper day, focus empty body. If unlock fails or pane changes, insert nothing. |
| Existing same-day entries / identical timestamps / clock moves backward | Insert by stored real instant within correct original-day bucket, ties newest explicit action first then preserve source order. Do not invent monotonic timestamps. Day buckets stay descending original calendar dates; backward-clock creation can land below newer real-date bucket, with no redating. |
| Empty note or title-only note; ordinary date-looking legacy headings without a complete day+entry pair | No source mutation on open. Legacy has Undated count0 when empty/1 otherwise. First explicit creation inserts standard day/entry headings and only inserts persisted Undated heading when original non-title body exists. |
| Legacy note first dated creation; Undo/Redo; CRLF and multibyte bodies | One transaction adds new heading structure without moving/copying original nodes, preserves original text/protected spans/EOL, keeps initial H1 title first, and isolates history. Undo restores original note exactly; Redo restores same captured timestamp, never recaptures clock. |
| Count includes an empty newly created entry | Entry count is per marker, so empty entry counts1. No placeholder text is persisted. Empty body remains an editable paragraph inside its entry. |
| Collapse day containing caret, selected text or active composition | Keep day expanded and announce why; leave selection/composition unchanged. Other eligible day collapses mutate view only. Bottom button remains reachable after final section. |
| Find a match in a collapsed day that also contains folded lazy code or caption | Full live counts include hidden body. Authorized navigation expands its day, then original CM/caption reveal; one deadline, exact identities and no source/selection/history/lock mutation. Passive search results never expand. |
| Two panes/windows, external source edit, reload and recovery | Each pane owns independent collapse state. Canonical source replacement rebuilds projection; no shared query or collapse metadata persists. Native conflict/draft recovery remains authoritative and New entry cannot overwrite newer content. |
| Reserved-looking headings in code/quotes, malformed leap dates, literal examples in Undated | Only direct document children in opted-in dated section participate. Code/quotes/Undated stay literal. Invalid opted-in structure is visible diagnostic with no guessed grouping or data loss. |

**Invariants to preserve**

- Existing single Milkdown/native TextDocument, unchanged intent/source/proof/version checks, exact source preservation and300ms idle validation; s1 context analyzeBundles[0] and completed S001/S003 records in epicImpact.sources. [[c1]]
- Saved-only daemon list/index, H1 title and exact three-line preview/body search semantics; no unsaved or implicit repository enrollment; s1 context analyzeBundles[0] and completed S002 records. [[c2]]
- Full live Find including folded code/captions, exact current request and revocable reveal authority, no source/selection/history change, plus focus-neutral native observation; s1 context analyzeBundles[0:2] and completed S003 records. [[c3]]
- Retain S003 human override, failed1500ms typing acceptance and withheld current qualification; tests/approval never manufacture a pass or erase history. No adjacent lifecycle/link/context feature implementation. [[c4]]

## 7. Test strategy

**Test framework:** `Existing node:test/assert and Node22 coordinator, emitted production browser bundles with actual configured Milkdown/CM workers, then trusted supported floor/current VS Code native fixtures. No production implementation or test execution is claimed by this design. Existing S001/S002/S003 regression groups remain intact; add S004 groups and independent source/range oracles. Early browser integration prototype is an explicit build stop gate for public PM day-collapse/marker protection/history/Find composition; do not continue if it requires private library internals or weakened source authority. Capture exact current source/runtime/corpus/tool hashes and all failures. Required performance remains1MiB source/2MiB bridge,<=4ms projection slices,300ms idle validation,<=150ms median keystroke render,<=1500ms ordinaryp95/latest burst/sustained/resumed acknowledgement; Findp95<=500ms, mountednavigationp95<=150ms and total lazy reveal<=2s. S003 corrected floor1991.5ms acknowledgement failure and withheld current qualification remain inherited open evidence; S004 cannot inherit a passing verdict from that override. Report failures distinctly and obtain explicit human acceptance if unresolved, with no budget/sample/clock changes or focus-changing observations.`

**Test levels**

- **unit** — Closed date convention and pure model/mapping correctness.
  - Subjects: `DatedGrammarAndCalendar: exact heading depths/unmarked text, complete-pair opt-in, Gregorian/leap/time/offset validation and strict ranges`, `OriginalCreationDay: editing/append/zone/DST/mtime do not restamp; real-clock backward and equal timestamps preserve original-day/instant ordering`, `DayEntryRanges: unique ordered days, valid containment/Undated and0/1legacy count, body headings/code/quotes remain literal, duplicate/out-of-order/mismatch diagnostics`, `ProjectionOwnershipAndBounds: immutable Doc/generation cancel, affected-range updates/yield<=4ms, dense full1MiB metadata with complete counts and no hidden cap`
  - Fixtures: `Independent fixed clock/time-zone local-field fixtures including DST transitions, leap years and±14:00`, `PM documents from the real configured schema and independent source-range oracle`
- **integration** — Actual source-authorized editor creation, structure, collapse and Find composition.
  - Subjects: `PublicViewCompatibilityGate: all real node types/tables/lists/code/images/math, empty paragraphs and multi-pane teardown; no private nodeview access or DOM reordering`, `BottomIconCreation: locked/editable paths, unlock/flush barriers, duplicate clicks, correct top insertion/focus and conflict/IME/deletion/stale abort`, `CreationSourceFidelity: existing canonical marker text stays unchanged after body edits, normal Markdown heading codec parity, protected spans/EOL/Unicode/whitespace exactness and1MiB marker-overhead overflow`, `LegacyCreationUndoRedo: no source change on open/toggle, first explicit insertion preserves legacy body/H1, one isolated Undo returns exact original source and Redo retains same timestamp`, `MarkerAndHiddenRangeEditing: partial marker/boundary/hidden edits atomically refused, whole entry/day cleanup and select-all delete safe, mapped history inversion/host snapshot distinguished`, `DayCollapseA11y: Enter/Space aria-expanded accurate count, title/Undated ordering, refusal to hide caret/selection/IME, no source/selection/history/save/proof effect`, `FindDayReveal: full unsaved counts in collapsed days including prose/formatting/captions/lazy folded CM, expansion before existing reveal with one deadline; stale/revoked generation never toggles; collapse updates viewport windows without rescan`, `S001S002S003CrossStory: native lock/Save/Undo/autosave/recovery/conflicts/click-only Send, saved-only list title/preview/relevance/delete and all original Find regressions`
  - Fixtures: `Production-emitted editor and Find assets under existing CSP`, `Exact raw source capture and PM/CM/caret/history/proof counters`, `Stale awaited unlock/flush/reveal fixtures and fake-clock controller checks (not timing qualification)`
- **live** — Verify real trusted UI behavior and full-bound resource/performance on both supported hosts.
  - Subjects: `NativeDatedAuthoringLifecycle: trusted bottom icon click, body edit preserves date, locked mode, Undo/Redo/reload/conflict/recovery and native Save/autosave`, `NativeGroupedFindAndAccessibility: real keyboard header toggles/Tab order, hidden content inaccessible, prose/caption/lazy-folded-code reveal, stale source interaction preserves caret and no implicit Send`, `NativeFullBoundPerformance: original40typing samples and original133Find rows plus S004 dense entry/day corpus on both floor/current; exact unchanged clocks/no focus-mutating diagnostic reads, failure retention and owned process cleanup`
  - Fixtures: `Existing isolated native runners and admitted full1MiB corpus; record actual host version/hardware/source/runtime/tool/corpus hashes`, `Dense minimum-length entry/day data and full code/image/table corpus, cold/warm/continuous/burst/resumed input`, `All failed attempts preserved; no unchanged retries used to select a pass`
- **contract** — Guard packaging, independent native verifier, saved index and rollback.
  - Subjects: `PackagedDatedRuntime: inspect actual VSIX runtime bytes/CSP/activation and required workers; no test instrumentation/vendor internals/new IPC`, `SavedListDateContent: H1 title remains source, saved-only generation changes after actual save, exact3linepreview/search includes standard dated headings with unchanged caps/ranking`, `RollbackDatedMarkdown: old editor reads portable dated source without open-time rewrite, return to new editor preserves content, refused old syntax keeps original source/draft, portable fixtures not Git-only commits`
  - Fixtures: `Actual packaged VSIX bytes`, `Saved-source daemon/list bridge fixtures`, `Portable recorded old/new source fixtures with SHA/provenance`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `DatedGrammarAndCalendar`, `OriginalCreationDay`, `DayEntryRanges`, `ProjectionOwnershipAndBounds`, `PublicViewCompatibilityGate`, `DayCollapseA11y`, `MarkerAndHiddenRangeEditing`, `FindDayReveal`, `S001S002S003CrossStory`, `NativeGroupedFindAndAccessibility`, `NativeFullBoundPerformance`, `SavedListDateContent`, `RollbackDatedMarkdown` |
| `ac2` | `BottomIconCreation`, `CreationSourceFidelity`, `LegacyCreationUndoRedo`, `OriginalCreationDay`, `NativeDatedAuthoringLifecycle`, `NativeFullBoundPerformance`, `PackagedDatedRuntime` |

## 8. Migration

**State before:** S001 BUILD69 and S002 BUILD47 completed; S003 BUILD24 completed by explicit human override retaining failed t10/t11, floor typing acknowledgementp951991.5ms/resumed1829.6ms above1500ms and missing corrected current-host qualification. Existing .md notes have no S004 convention/migration. HLD7 approved; S004 design only. User decisions: edit existing block retains original timestamp/day, bottom edit icon explicitly adds a new block at top, no automatic typing/day-rollover block.

**State after:** Same native Markdown files/editor/proof/index/identity contracts, with standard day/timestamp headings only after explicit entry creation. Canonical day sections support per-pane collapse/counts and Find reveal; plain legacy remains Undated without open-time write. No sidecar/DB/schema/index migration or source rewrite on activation. Source timestamp is visible/searchable as ordinary text, never private insrc-* prefix. Qualified runtime and evidence required before declaring implementation complete; inherited failures remain visible.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Finish/present this LLD with UX and interaction companions, self-check scope/source/Find/history/legacy behavior, then obtain specific human LLD approval. Next author/present/approve tracked S004 PLAN after fresh impact analysis; no product edits before those gates. — ↩ rollbackable
2. First tracked build gate prototypes public PM decorations/heading content protection/whole-block deletion/native history/visible ranges and original S003 Find reveal against actual configured production renderer and independent native grammar. Only standard heading nodes; no private vendor patches or new source/proof schema. If gate fails stop for design correction before broad build. — ↩ rollbackable
3. Implement the private date grammar/model and guarded bottom action, then day view state and private pre-reveal adapter. Use one actual PM Doc and existing native validation/recovery. Preserve source exactly on open; every first legacy conversion is one explicit undoable transaction after unlock/flush barriers. Keep independent safety checks; no content stored outside existing .md document. — ↩ rollbackable
4. Run original cross-story safety/regression groups plus S004 malformed/calendar/creation/history/collapse/stale/legacy/list/package gates. Freeze actual runtime bytes and run both required native hosts with unchanged original typing/Find workloads plus dense dated corpus. Record all failures, inherited floor issue and current-host status. Do not use S003 override as a pass or quietly change performance budgets. — ↩ rollbackable
5. Present actual BUILD/TESTS/evidence for human approval, retain any failures as failures, and only then complete S004. Roll back extension to previous qualified build if required: date headings remain ordinary Markdown readable by old editor; no data rewrite. Undo unsaved/new creation through existing history only under current document authority, never auto-strip date headings or infer a previous version. — ↩ rollbackable

**Backward compat:** Forward/backward readable ordinary Markdown headings, no extension file format dependency or hidden metadata. Existing source-admission refusal behavior, fixed note/bridge bounds, native history/recovery and daemon saved-only indexing remain. Previous clients display the headings as text. Do not claim arbitrary concurrent old/new structured mutations preserve S004 grouping; external noncanonical source is surfaced visibly and never repaired on open. Original legacy content is preserved; no dated entry inferred from mtime.

## 9. Alternatives considered

### 9.1 a1: Entry timestamp headings with derived day grouping

One reserved ordinary Markdown heading starts each entry; day groups are inferred.

Bottom edit icon creates a timestamped block at top per user decision; existing-block edits retain original timestamp and original creation-day grouping. Store timestamp with numeric offset in a reserved top-level heading; derive day sections/collapse from the immutable document. Plain legacy content remains Undated. No automatic creation from typing or day rollover. To group externally interleaved days, this shape needs either a second view order or explicit normalization, which must not silently rewrite content.

**Rejected because:** Less source structure but more complex noncontiguous grouping and unsafe temptation to reorder live DOM.

### 9.2 a2: Explicit day and timestamp entry headings — **CHOSEN**

Ordinary Markdown day sections contain timestamped entry blocks in the same source and editing order.

Store a reserved day H2 and reserved timestamp H3 per entry. Bottom edit icon is an explicit New dated entry action, creating at top in descending creation-day order and focusing its empty body; editing/appending in an existing block never creates another or changes its original creation timestamp/day, including after a timezone change. Reuse existing date section, prepend within it; keep leading note title and Undated legacy content without rewriting on open. Collapse is view-only on contiguous source ranges and full-document Find reveals the relevant day before existing code/caption reveal. Define closed marker recognition and non-destructive diagnostics for invalid or externally reordered date structures.

## 10. UX

- [UX mock](./ux-mock.html)

## 11. References

- **[[c1]]** `code` `vscode-plugin/src/panels/scratch-markdown-milkdown.ts` — "Existing observer captures immutable document and serializes for recovery; full checks run after the typing gap."
- **[[c2]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/LLD.md`
- **[[c3]]** `code` `vscode-plugin/src/panels/scratch-find-view.ts`
- **[[c4]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/diagnostic-focus-complete/human-override.json`
- **[[c5]]** `stakeholder` `Current conversation: S004 dated-entry interaction decisions` — "Editing an existing dated block stays in that block; bottom edit icon adds a new dated block. Original date remains. New block at top is fine."
- **[[c6]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md`
- **[[c7]]** `analyze-bundle` `S004 context assembly` — "Graph coverage incomplete; no existing dated-entry capability established. Guessed scratch-editor subdirectory profile failed; actual renderer modules are files."
- **[[c40]]** `stakeholder` `User chat — Milkdown direction selected, 2026-11-27` — "User rejected clipboard/two views, requested embeddable JS Markdown libraries, checked Milkdown and said it looks good. Normal VS Code save behavior accepted; Send requires a click and only inserts in"
- **[[c41]]** `doc` `https://milkdown.dev/docs/api/crepe` — "Crepe has a configurable floating selection toolbar; library controls and plugins are owned by the embedding application. Source confirms editable control and customizable tooltip; no integration/roun"
- **[[c42]]** `doc` `https://code.visualstudio.com/api/extension-guides/custom-editors` — "CustomTextEditorProvider renders an owned webview over a VS Code TextDocument; changes must synchronize to that document."
- **[[c43]]** `analyze-bundle` `HLD context assembly: scratchpad profile/import/convention and selection-reuse analysis` — "Existing scratchpad controller, store, scratch host, activation and tests provide integration seams. Graph coverage is incomplete and supplemented by direct reads."
- **[[c44]]** `code` `vscode-plugin/src/panels/scratch-idle-validation.ts:15-67` — "One running immutable candidate and the latest typing generation."
- **[[c45]]** `code` `vscode-plugin/src/panels/scratch-validation-client.ts:139-168` — "Superseded work loses candidate publication rights; only explicit revocation also clears an established source proof."
- **[[c46]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-PERFORMANCE.json` — "Final foreground floor passes; final foreground current resumed sample39 is1681.2ms."
- **[[c47]]** `analyze-bundle` `HLD context assembly: validation scheduling discovery` — "Located ScratchIdleValidation, observeScratchMarkdown, ScratchValidationClient and the browser validator factory; source inspection supplements incomplete usage graph."
- **[[c48]]** `stakeholder` `Current conversation: retain1500ms and design validation-scheduling fix` — "Keep 1.5 s and design a validation-scheduling fix (recommended) - yes"
- **[[c49]]** `stakeholder` `Current conversation: fix task10 native authoring failure` — "so fix the failure"
- **[[c50]]** `analyze-bundle` `HLD context assembly: exact whitespace codec and ownership discovery` — "Existing shared configured codec is consumed by editor/observer and fixed configured browser worker; partial reuse, no complete whitespace-preserving serializer. Direct source inspection supplements i"
- **[[c51]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-WHITESPACE-DIAGNOSIS.json` — "Configured codec drops final paragraph space during reparse. Temporary text-handler character-reference prototype preserves the reported paragraph's exact intent; marked-edge and synthetic multiline m"

## Citations

- **[[c1]]** `code` `vscode-plugin/src/panels/scratch-markdown-milkdown.ts` — "Existing observer captures immutable document and serializes for recovery; full checks run after the typing gap."
- **[[c2]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/LLD.md`
- **[[c3]]** `code` `vscode-plugin/src/panels/scratch-find-view.ts`
- **[[c4]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/diagnostic-focus-complete/human-override.json`
- **[[c5]]** `stakeholder` `Current conversation: S004 dated-entry interaction decisions` — "Editing an existing dated block stays in that block; bottom edit icon adds a new dated block. Original date remains. New block at top is fine."
- **[[c6]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md`
- **[[c7]]** `analyze-bundle` `S004 context assembly` — "Graph coverage incomplete; no existing dated-entry capability established. Guessed scratch-editor subdirectory profile failed; actual renderer modules are files."
- **[[c40]]** `stakeholder` `User chat — Milkdown direction selected, 2026-11-27` — "User rejected clipboard/two views, requested embeddable JS Markdown libraries, checked Milkdown and said it looks good. Normal VS Code save behavior accepted; Send requires a click and only inserts in"
- **[[c41]]** `doc` `https://milkdown.dev/docs/api/crepe` — "Crepe has a configurable floating selection toolbar; library controls and plugins are owned by the embedding application. Source confirms editable control and customizable tooltip; no integration/roun"
- **[[c42]]** `doc` `https://code.visualstudio.com/api/extension-guides/custom-editors` — "CustomTextEditorProvider renders an owned webview over a VS Code TextDocument; changes must synchronize to that document."
- **[[c43]]** `analyze-bundle` `HLD context assembly: scratchpad profile/import/convention and selection-reuse analysis` — "Existing scratchpad controller, store, scratch host, activation and tests provide integration seams. Graph coverage is incomplete and supplemented by direct reads."
- **[[c44]]** `code` `vscode-plugin/src/panels/scratch-idle-validation.ts:15-67` — "One running immutable candidate and the latest typing generation."
- **[[c45]]** `code` `vscode-plugin/src/panels/scratch-validation-client.ts:139-168` — "Superseded work loses candidate publication rights; only explicit revocation also clears an established source proof."
- **[[c46]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-PERFORMANCE.json` — "Final foreground floor passes; final foreground current resumed sample39 is1681.2ms."
- **[[c47]]** `analyze-bundle` `HLD context assembly: validation scheduling discovery` — "Located ScratchIdleValidation, observeScratchMarkdown, ScratchValidationClient and the browser validator factory; source inspection supplements incomplete usage graph."
- **[[c48]]** `stakeholder` `Current conversation: retain1500ms and design validation-scheduling fix` — "Keep 1.5 s and design a validation-scheduling fix (recommended) - yes"
- **[[c49]]** `stakeholder` `Current conversation: fix task10 native authoring failure` — "so fix the failure"
- **[[c50]]** `analyze-bundle` `HLD context assembly: exact whitespace codec and ownership discovery` — "Existing shared configured codec is consumed by editor/observer and fixed configured browser worker; partial reuse, no complete whitespace-preserving serializer. Direct source inspection supplements i"
- **[[c51]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-WHITESPACE-DIAGNOSIS.json` — "Configured codec drops final paragraph space during reparse. Temporary text-handler character-reference prototype preserves the reported paragraph's exact intent; marked-edge and synthetic multiline m"
