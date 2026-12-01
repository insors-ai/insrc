<!-- insrc:artifact LLD-2846f076fd5f785f-s4 -->

# LLD: STORY-2846f076fd5f785f-s4 — Dated entries in pads

## Summary

**Epic:** `linked-scratchpads-vs-code`
**HLD base run:** `wf-1796143601746-tm0np2`
**HLD effective hash:** `5633fd94ad12...`
**Tracker:** [insors-ai/insrc#432](https://github.com/insors-ai/insrc/issues/432)

Keep the single Markdown pane and explicit bottom pencil action for new dated entries; ordinary edits retain their original timestamp and day. This revision specifies HLD8's narrow empty-body representation and exact source-preserving creation, with isolated native history and unchanged verification. Task1–4 evidence remains historical; task5 and changed-runtime qualification remain to be built.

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

S001 owns the shared codec, admission, source/native history and independent verification; HLD8 authorizes only the narrow empty-root-paragraph repair during open S004 task5. S002 retains saved raw-source matching and first three physical body lines, including canonical marker text where present. S003 retains live rendered-text Find and its day-reveal adapter; empty paragraphs add no literal marker text. S003 completed by human override with recorded task10/11 failures, including ordinary p95 1991.5ms and resumed 1829.6ms against unchanged 1500ms. S004 tasks1–4 passes and all attempts remain historical; changed codec/runtime requires current affected requalification, not reset or acceptance by prototype.

**Sources:**
- .insrc/artifacts/BUILD-2846f076fd5f785f-s1.json
- .insrc/artifacts/BUILD-2846f076fd5f785f-s2.json
- .insrc/artifacts/BUILD-2846f076fd5f785f-s3.json
- .insrc/artifacts/BUILD-2846f076fd5f785f-s4.json
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md

## 2. HLD context

> See **HLD-2846f076fd5f785f** § 2. Framework summary

**Rollout phase:** Phase B2 — List, find, dated entries, lifecycle

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Milkdown + Crepe hosted in one VS Code CustomTextEditorProvider pane is private to s1. It owns rendering/editing, per-pane lock/pencil controls, explicit selection Send popup, versioned transaction/document synchronization, local asset packaging and TextDocument lifecycle integration. It preserves the .md file and sc1 identity, replaces the old textarea/save protocol atomically and retains browse/new/delete/send/list-refresh behavior. Locked mode keeps selection and Send available; a custom tooltip may be needed because default formatting toolbars can hide when read-only. No s8 attachments, s7 metadata persistence, backlinks or search ranking are implemented here. Scheduling compatibility repair: S003's existing open task10 may repair obsolete, unaccepted configured-renderer validation scheduling in the reused S001 pane modules. This is not an ownership transfer: S001 retains sc1, rendering/editing, the validator proof lifecycle and all native TextDocument/recovery/action authority; the independent native host verifier and its document-owned executor are unchanged. The detailed S003 LLD must specify safe retirement, readiness, epoch fencing, accepted-handoff protection and failure handling before implementation. No shared contract, public IPC, storage representation or additional feature surface is introduced. [[c44]] [[c45]] Under this revision, still-open S003 task10 may also repair the shared configured serializer for the confirmed ordinary text-edge whitespace loss: represent otherwise discarded spaces with standard Markdown character references so accepted drafts reparse to the exact intended text and marks. S001 retains codec ownership. Use one shared configuration for live editor and configured worker; keep fixed engine/client class/host source verifier, exact intent equality and source-span checks intact. Do not trim intent or silently relocate marks, patch vendor internals, rewrite notes on open or alter source/protocol/storage/schema/identity contracts. No blanket normalization or entity substitution inside code, destinations or raw protected syntax. Unsupported shapes stay refused with original and copyable draft retained. Any encoded expansion is subject to the existing final1MiB note/2MiB message bounds, with no truncation or bound waiver. Detailed LLD must define precise coverage, escaping, mark/Unicode/CRLF/code/caption and hostile-input parity checks; prototype success is not build qualification. [[c49]] [[c50]] [[c51]]

S004 empty-body compatibility amendment: still-open S004 task5 may repair the S001-owned shared configured codec and closed source admission solely to preserve focusable empty root paragraphs in nontrivial documents using canonical standalone `<br />`. This intentionally extends the editable source subset only for that exact representation; it is not general HTML support. Preserve truly empty documents, nested paragraph/list/table behavior, exact intended-document equality, source fingerprints/protected spans and both independent verification paths. Use existing public schema configuration in renderer and configured worker; do not add node types, persisted metadata, public IPC, a second editor, vendor patches, implicit Save/Send or rewrite on open. Reject all other HTML, attributes, inline/nested marker uses and noncanonical variants. Detailed S004 LLD/PLAN must define contextual eligibility, raw marker grammar, failure/recovery, source preservation, Unicode/CRLF and final1MiB/2MiB expansion checks, then obtain explicit approval before implementation. Existing S001 ownership and completed-story records remain intact; new codec/runtime changes require affected cross-story, hostile-source, exact source/native Undo/Redo, packaged and both-host full-bound requalification. Prototype parsing success is not acceptance. [[c52]] [[c53]] [[c55]] — owns `sc1`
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

Exactly one normal focusable button after the note content, at the bottom of the same pane, accessible name/title 'New dated entry', pencil glyph, Enter/Space support; no auto insertion on selection or typing, no second reading view. On activation suppress stale selection Send capture and reject duplicate in-flight clicks; use existing lock transition to unlock if necessary, then existing pending-action flush barrier, and recheck pane/session/disposal/conflict/deletion/IME/current Doc and native admission. Only after those checks capture one creation timestamp and prepare one immutable PM transaction. Insert the new entry before older entries in the correct original-local-date group, create the group in descending order if absent, keeping note H1 first. Normally this is the top of the note, as user confirmed; a real clock moving backward inserts into its correct older group rather than inventing a newer date. Same-day multiple offsets use captured instants for entry ordering; timestamps never rewrite existing blocks. For legacy conversion, only upon this explicit action insert day/entry plus an Undated heading before original body (when nonempty), preserving original nodes/order; no content copy, date inference or silent migration. One creation/legacy-conversion operation is one isolated Undo history event with no automatic disk Save or chat Send. Focus empty body, expand target day, scroll into view, keep edit mode after success; rejection before dispatch creates no block, post-dispatch validation failure retains complete draft through current recovery path without issuing a second insertion. Disable while pending creation/composition/failed/conflicted/deleting/unsupported source; native external changes while awaiting flush invalidate proposal rather than rebasing it implicitly. Reset only after canonical confirmation/refusal and preserve explicit Retry semantics. Shared source1MiB/final serialization and2MiB message bounds apply to marker overhead; refuse without clipping. Amendment: after dispatch freeze body editing until exact canonical confirmation/refusal and expedite via existing flush, isolating creation from immediate typing. Focus the empty body and restore editable mode only after confirmation. Map raw-source AST root-heading occurrences by order/depth/plain value against the exact current PM projection; never search timestamp strings for offsets. Preserve old prefix/suffix byte-for-byte: wrapper syntax, whitespace, LF/CRLF and BOM at file start. No-title insertion begins after BOM; title insertion anchors after initial root H1. Reuse separators, adding necessary separators only to inserted text; retain original body bytes and add Undated only for nonempty legacy body. Abort ambiguous/stale mapping. After unlock/flush and final eligibility, capture clock once; no await between final candidate registration and dispatch. A private exact transaction witness binds beforeDoc/afterDoc/steps and raw candidate, consumed once by source capture. Only internally constructed legal creation can register; no arbitrary allow method or metadata grant. Exact intent/source staging/independent native verification still run; clear witness on refusal/disposal, never silently retry.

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

No daemon tool/IPC/schema/persistence/registration changes and no DB access from plugin. Existing same configured codec, fixed independent native grammar verifier, exact intent/span/roundtrip checks, source versions/digests, accepted handoffs,300ms idle scheduling, full draft retention/native TextDocument Save/Undo/Redo/autosave and normal conflict lifecycle remain authoritative. Adding standard heading nodes cannot exempt markers/body from verification or silently normalize whitespace. Group computation consumes existing immutable PM Doc, never reparses full Markdown per keystroke; update maps/affected ranges with bounded<=4ms yielding scans and generation cancellation, defer full rebuild beyond active typing rather than blocking input. Enforce original1MiB final source and2MiB bridge; no new arbitrary entry-count cap/truncation. S002 reads exact saved bytes, title H1 remains first, generated date headings are ordinary saved body content under unchanged preview/search semantics; no special suppression or index format change. S003 current floor typing p95ack1991.5ms/resumed1829.6ms exceed1500ms and corrected current target withheld; do not turn old override into S004 pass, retune budget or claim old passes current. Require both-host current-runtime full-bound safety/Find/typing/package checks and expose inherited failures separately before human acceptance. HLD8 permits only the canonical eligible empty-root-paragraph extension under S001 ownership. Equivalence/digest, fingerprints/protected spans, proof/client class/IPC and independent host verifier remain unchanged. Saved search may match literal marker text and preview the first three physical body lines; live Find sees an empty paragraph with no literal marker text.

**Call sites:**
- `vscode-plugin/src/panels/scratch-editor-webview.ts`
- `vscode-plugin/src/panels/scratch-markdown-milkdown.ts`
- `vscode-plugin/src/panels/scratch-markdown-codec.ts`
- `vscode-plugin/src/panels/scratch-markdown.ts`
- `vscode-plugin/src/panels/scratch-find-view.ts`
- `vscode-plugin/src/chat/scratch-host.ts`

### 4.6 `Canonical eligible root empty paragraph (HLD8 compatibility repair)` — invariant-change

Wrap public paragraphSchema configuration inside configureScratchSchema, shared by live editor and configured background codec. Delegate original serializer for all noneligible paragraphs. Eligible: empty inline content, direct root serialization parent, immediate preceding root sibling is a meaningful content/block node or previous canonical marker. An empty AST paragraph alone does not qualify; inspect only the immediate sibling, never rescan all preceding siblings. Emit one html AST leaf with exact value <br /> using public state.top()/state.addNode APIs. First/only empty paragraph retains original serialization; leading empty paragraphs are not newly supported. Nested list/quote/table paragraphs delegate unchanged. No new schema node or vendor patch. Closed syntax inspection retains parent/index: admit only a direct root HTML leaf with exact raw span/value <br />, column1, entire physical source line without surrounding whitespace, in matching preceding-root context. LF/CRLF terminators allowed. Consecutive markers qualify only as a chain after meaningful root content. All other HTML, attributes/comments/scripts, inline/nested forms, case/spacing aliases and indentation remain refused; do not add html to the general supported set. Parsing must yield exact intended paragraph in configured renderer and worker; preserve raw fingerprints/spans and exact equivalence. Truly empty source remains supported. Body typing replaces the empty leaf through ordinary admission, with timestamp unchanged. No rewrite on open. Final UTF8 source and bridge bytes include all marker/separator/entity expansion; refuse atomically at unchanged1MiB/2MiB bounds.

**Call sites:**
- `vscode-plugin/src/panels/scratch-markdown-codec.ts`
- `vscode-plugin/src/panels/scratch-markdown.ts`
- `vscode-plugin/src/panels/scratch-markdown-milkdown.ts`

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
- **Noncanonical HTML or empty-body mismatch** (recoverable)
  - Detection: Closed AST parent/index and exact raw-line inspection rejects every HTML shape outside approved root context; both configured and native proof paths compare exact intended document and retained spans.
  - Response: Refuse whole candidate, preserve original and complete copyable recovery draft; never drop the empty paragraph, broaden HTML support or retry a header-only insertion.
  - User impact: No empty body silently disappears and hostile HTML cannot become editable by alias.
- **Raw source anchors or one-shot creation witness no longer match** (recoverable)
  - Detection: Compare exact source/session/Doc/version/digest and ordered root-heading AST offsets with projection after every await and immediately before dispatch; reject stale, replayed, appended or metadata-forged transaction identity.
  - Response: Before dispatch abort with existing source intact. After dispatch retain recovery draft and restore controls on canonical refusal. No rebase, second insertion or reuse of a consumed witness.
  - User impact: No stale overwrite, duplicate timestamp or unrelated Markdown normalization.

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
| Canonical root <br /> after a heading, a chain of empty paragraphs, empty source, and nested empty list/table paragraphs | Eligible root leaves round-trip exactly; empty source and delegated nested behavior remain unchanged. Lone/leading/noncanonical markers remain refused if not eligible. No generic HTML admission. |
| BOM, CRLF, astral characters, combining marks, legacy emphasis wrappers, near1MiB source | Raw splice preserves all old bytes and BOM position; offsets use UTF16 while bounds use final UTF8/bridge bytes. Marker/separator expansion overflow refuses atomically. One Undo/Redo restores exact old/new bytes. |
| Typing immediately after clicking creation; late external source change or refusal | Editing remains frozen during canonical confirmation so creation stays one isolated native event. After exact confirmation focus empty body and allow typing; on refusal retain recovery and never issue a second action. |

**Invariants to preserve**

- Existing single Milkdown/native TextDocument, unchanged intent/source/proof/version checks, exact source preservation and300ms idle validation; s1 context analyzeBundles[0] and completed S001/S003 records in epicImpact.sources. [[c1]]
- Saved-only daemon list/index, H1 title and exact three-line preview/body search semantics; no unsaved or implicit repository enrollment; s1 context analyzeBundles[0] and completed S002 records. [[c2]]
- Full live Find including folded code/captions, exact current request and revocable reveal authority, no source/selection/history change, plus focus-neutral native observation; s1 analyzeBundles[0] and epicImpact.sources and completed S003 records. [[c3]]
- Retain S003 human override, failed1500ms typing acceptance and withheld current qualification; tests/approval never manufacture a pass or erase history. No adjacent lifecycle/link/context feature implementation. [[c4]]

## 7. Test strategy

**Test framework:** `Existing node:test/assert and Node22 coordinator, emitted production browser bundles with actual configured Milkdown/CM workers, then trusted supported floor/current VS Code native fixtures. No production implementation or test execution is claimed by this design. Existing S001/S002/S003 regression groups remain intact; add S004 groups and independent source/range oracles. Early browser integration prototype is an explicit build stop gate for public PM day-collapse/marker protection/history/Find composition; do not continue if it requires private library internals or weakened source authority. Capture exact current source/runtime/corpus/tool hashes and all failures. Required performance remains1MiB source/2MiB bridge,<=4ms projection slices,300ms idle validation,<=150ms median keystroke render,<=1500ms ordinaryp95/latest burst/sustained/resumed acknowledgement; Findp95<=500ms, mountednavigationp95<=150ms and total lazy reveal<=2s. S003 corrected floor1991.5ms acknowledgement failure and withheld current qualification remain inherited open evidence; S004 cannot inherit a passing verdict from that override. Report failures distinctly and obtain explicit human acceptance if unresolved, with no budget/sample/clock changes or focus-changing observations. Amendment accounting: retain original11 task IDs and22 named groups, including historical t1–4 passes and all failures. Extend existing task5 groups with the codec repair; task8/9/10/11 refresh affected current source/runtime evidence. Characterization runs a2f8cbc6-c74f-4f26-998e-7f4164fcceb7 (expected-admit failed) and88a9f1bc-7942-4342-b007-27aaaef9c65f (safe refusal passed) are diagnostics, not task5 acceptance. Do not alter original workloads, clocks, budgets or focus behavior.`

**Test levels**

- **unit** — Closed date convention and pure model/mapping correctness.
  - Subjects: `DatedGrammarAndCalendar: exact heading depths/unmarked text, complete-pair opt-in, Gregorian/leap/time/offset validation and strict ranges`, `OriginalCreationDay: editing/append/zone/DST/mtime do not restamp; real-clock backward and equal timestamps preserve original-day/instant ordering`, `DayEntryRanges: unique ordered days, valid containment/Undated and0/1legacy count, body headings/code/quotes remain literal, duplicate/out-of-order/mismatch diagnostics`, `ProjectionOwnershipAndBounds: immutable Doc/generation cancel, affected-range updates/yield<=4ms, dense full1MiB metadata with complete counts and no hidden cap`
  - Fixtures: `Independent fixed clock/time-zone local-field fixtures including DST transitions, leap years and±14:00`, `PM documents from the real configured schema and independent source-range oracle`
- **integration** — Actual source-authorized editor creation, structure, collapse and Find composition.
  - Subjects: `PublicViewCompatibilityGate: all real node types/tables/lists/code/images/math, empty paragraphs and multi-pane teardown; no private nodeview access or DOM reordering`, `BottomIconCreation: locked/editable paths, unlock/flush barriers, duplicate clicks, correct top insertion/focus and conflict/IME/deletion/stale abort`, `CreationSourceFidelity: existing canonical marker text stays unchanged after body edits, normal Markdown heading codec parity, protected spans/EOL/Unicode/whitespace exactness and1MiB marker-overhead overflow`, `LegacyCreationUndoRedo: no source change on open/toggle, first explicit insertion preserves legacy body/H1, one isolated Undo returns exact original source and Redo retains same timestamp`, `MarkerAndHiddenRangeEditing: partial marker/boundary/hidden edits atomically refused, whole entry/day cleanup and select-all delete safe, mapped history inversion/host snapshot distinguished`, `DayCollapseA11y: Enter/Space aria-expanded accurate count, title/Undated ordering, refusal to hide caret/selection/IME, no source/selection/history/save/proof effect`, `FindDayReveal: full unsaved counts in collapsed days including prose/formatting/captions/lazy folded CM, expansion before existing reveal with one deadline; stale/revoked generation never toggles; collapse updates viewport windows without rescan`, `S001S002S003CrossStory: native lock/Save/Undo/autosave/recovery/conflicts/click-only Send, saved-only list title/preview/relevance/delete and all original Find regressions`, `GuardedHistoryAndForgedMetadata: retain PLAN's task4 group for private canonical/history identities, forged/appended metadata and exact native inverses`, `CanceledDayRevealAndViewportWindows: retain PLAN's task7 group for revocation/cancel/viewport safety`, `CreationSourceFidelity amendment: real configured renderer/worker root empty paragraph roundtrip; empty source; leading/noneligible/nested/list/table shapes; consecutive marker chain; all HTML aliases/attributes/inline/nested/script/comment hostile forms refuse. Raw BOM/LF/CRLF/Unicode/escaping/legacy wrapper bytes remain exact; header-only draft with intended empty paragraph must still refuse; size expansion tested at/beyond final1MiB and2MiB`, `BottomIconCreation amendment: one-shot candidate identity/replay/append forgery, ambiguous heading offsets, duplicate headings in code/Undated, post-await external edit and local flush version change; freeze typing until canonical confirmation, isolate history, then focus editable empty paragraph`
  - Fixtures: `Production-emitted editor and Find assets under existing CSP`, `Exact raw source capture and PM/CM/caret/history/proof counters`, `Stale awaited unlock/flush/reveal fixtures and fake-clock controller checks (not timing qualification)`
- **live** — Verify real trusted UI behavior and full-bound resource/performance on both supported hosts.
  - Subjects: `NativeDatedAuthoringLifecycle: trusted bottom icon click, body edit preserves date, locked mode, Undo/Redo/reload/conflict/recovery and native Save/autosave Include empty-note/title-only/legacy/existing-day creation, immediate typing isolation, exact source Undo/Redo, no implicit disk Save/Send, conflict/refusal recovery and raw worker/current runtime hashes.`, `NativeGroupedFindAndAccessibility: real keyboard header toggles/Tab order, hidden content inaccessible, prose/caption/lazy-folded-code reveal, stale source interaction preserves caret and no implicit Send`, `NativeFullBoundPerformance: original40typing samples and original133Find rows plus S004 dense entry/day corpus on both floor/current; exact unchanged clocks/no focus-mutating diagnostic reads, failure retention and owned process cleanup`
  - Fixtures: `Existing isolated native runners and admitted full1MiB corpus; record actual host version/hardware/source/runtime/tool/corpus hashes`, `Dense minimum-length entry/day data and full code/image/table corpus, cold/warm/continuous/burst/resumed input`, `All failed attempts preserved; no unchanged retries used to select a pass`
- **contract** — Guard packaging, independent native verifier, saved index and rollback.
  - Subjects: `PackagedDatedRuntime: inspect actual VSIX runtime bytes/CSP/activation and required workers; no test instrumentation/vendor internals/new IPC Bind raw current host-worker bytes and packaged renderer/configured-worker bytes to this codec repair.`, `SavedListDateContent: H1 title remains source, saved-only generation changes after actual save, exact3linepreview/search includes standard dated headings with unchanged caps/ranking Canonical <br /> remains raw saved text and can match a raw-source query; live Find does not gain literal tag text.`, `RollbackDatedMarkdown: old editor reads portable dated source without open-time rewrite, return to new editor preserves content, refused old syntax keeps original source/draft, portable fixtures not Git-only commits Older rich client may refuse the new narrow subset and fall back to existing text editor; prove original bytes retained, never strip markers.`, `FinalEvidenceAccounting: retain PLAN task11's named group; audit all22 groups,11tasks, actual current source/runtime/tool/corpus hashes, owned disposal, inherited/new failures and human gates without outcome resets.`
  - Fixtures: `Actual packaged VSIX bytes`, `Saved-source daemon/list bridge fixtures`, `Portable recorded old/new source fixtures with SHA/provenance`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `DatedGrammarAndCalendar`, `OriginalCreationDay`, `DayEntryRanges`, `ProjectionOwnershipAndBounds`, `PublicViewCompatibilityGate`, `DayCollapseA11y`, `MarkerAndHiddenRangeEditing`, `FindDayReveal`, `S001S002S003CrossStory`, `NativeGroupedFindAndAccessibility`, `NativeFullBoundPerformance`, `SavedListDateContent`, `RollbackDatedMarkdown` |
| `ac2` | `BottomIconCreation`, `CreationSourceFidelity`, `LegacyCreationUndoRedo`, `OriginalCreationDay`, `NativeDatedAuthoringLifecycle`, `NativeFullBoundPerformance`, `PackagedDatedRuntime` |

## 8. Migration

**State before:** S001 BUILD69 and S002 BUILD47 completed; S003 BUILD24 completed by human override with task10/11 failures and floor ordinaryp951991.5ms/resumed1829.6ms above1500ms, corrected current-host cohort withheld. S004 tasks1–4 passed; task5 preflight is blocked because current serialization drops the intended empty paragraph and strict admission correctly refuses. See s1 analyzeBundles[0], epicImpact.sources and S004/qualification/t5/T5-EMPTY-BODY-PREFLIGHT.md. HLD8 is approved. This LLD2 and follow-up PLAN2 still require specific approval; no new codec/source-admission product implementation is claimed.

**State after:** Same .md identity, source/proof/native lifecycle and saved index. Only deliberate eligible root empty paragraphs use canonical standalone <br />; only the explicit bottom action creates date structure. Exact source splice preserves legacy bytes and isolated native history. No on-open write, sidecar/schema/public IPC migration. Current changed-runtime evidence must be qualified; prior passes and inherited failures stay historical.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Present LLD2 and generated relevant companions, self-check exact marker grammar/context, byte preservation, history/fences and unchanged UX. Obtain specific human LLD2 approval; then author/present/approve PLAN2 with fresh impact analysis, original11 tasks/22 named groups and t1–4 evidence intact. No product edits before these gates. — ↩ rollbackable
2. Resume the already admitted open task5 after approved PLAN2. Build the narrow shared public-schema empty-root-paragraph encoding and closed admission, preserve empty/nested behavior and strict equality/spans/independent verification. Retain the original Task5 preflight failures and safety negative test, adding positive current-runtime qualification rather than rewriting history. — ↩ rollbackable
3. Build exact raw-source creation through verified root AST anchors and private one-shot candidate capture. Unlock/flush/current-source/IME/conflict fences precede one clock capture; one atomic creation, frozen edits until canonical confirmation, then empty-body focus. No automatic Save/Send/retry. Continue task6 onwards using existing projection/guard/hidden/Find ownership. — ↩ rollbackable
4. Run original cross-story safety/regression groups plus S004 malformed/calendar/creation/history/collapse/stale/legacy/list/package gates. Freeze actual runtime bytes and run both required native hosts with unchanged original typing/Find workloads plus dense dated corpus. Record all failures, inherited floor issue and current-host status. Do not use S003 override as a pass or quietly change performance budgets. — ↩ rollbackable
5. Present actual BUILD/TESTS/evidence for human approval, retain any failures as failures, and only then complete S004. Roll back extension to previous qualified build if required: date headings remain ordinary Markdown readable by old editor; no data rewrite. Undo unsaved/new creation through existing history only under current document authority, never auto-strip date headings or infer a previous version. — ↩ rollbackable

**Backward compat:** Forward/backward readable ordinary Markdown headings, no extension file format dependency or hidden metadata. Existing source-admission refusal behavior, fixed note/bridge bounds, native history/recovery and daemon saved-only indexing remain. Previous clients display the headings as text. Do not claim arbitrary concurrent old/new structured mutations preserve S004 grouping; external noncanonical source is surfaced visibly and never repaired on open. Original legacy content is preserved; no dated entry inferred from mtime. New canonical empty-body leaf intentionally extends editable syntax. Older rich clients can safely refuse it and use their existing text-editor fallback while preserving source bytes; qualify this behavior and never auto-strip markers. Saved raw-source and live rendered-text search retain their different existing semantics.

## 9. Alternatives considered

### 9.1 a1: Canonical empty-body leaf with exact source splice — **CHOSEN**

Extend only eligible empty root paragraphs and reuse the existing source verification pipeline.

Use the public shared paragraph schema serializer hook to emit canonical standalone <br /> only in approved root context; closed source admission recognizes exactly that contextual leaf. Explicit creation inserts source at verified AST root-heading offsets and binds the exact candidate to one private transaction, retaining both independent verification paths and native history.

### 9.2 a2: Canonical empty-body leaf with certified full serialization

Use the same narrow representation but permit creation only when full serialization proves every old source slice unchanged.

Retain the same root-only marker grammar and exact document equality, serialize the entire intended document through the shared codec, then compare all old source slices against their anchored positions and reject creation if any pre-existing byte changes. Never normalize existing Markdown merely to create a block.

**Rejected because:** Unnecessary full-serialization refusals undermine creation; never waive source preservation.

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
- **[[c52]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t5/T5-EMPTY-BODY-PREFLIGHT.md`
- **[[c53]]** `code` `vscode-plugin/src/panels/__tests__/scratch-dated-creation-codec.test.ts`
- **[[c55]]** `stakeholder` `Current conversation: explicit approval of HLD revision8 empty-body compatibility amendment, 2026-12-01`
- **[[c56]]** `analyze-bundle` `S004 LLD revision2 context assembly: five lookups, graph incompleteness disclosed`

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
- **[[c52]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t5/T5-EMPTY-BODY-PREFLIGHT.md`
- **[[c53]]** `code` `vscode-plugin/src/panels/__tests__/scratch-dated-creation-codec.test.ts`
- **[[c55]]** `stakeholder` `Current conversation: explicit approval of HLD revision8 empty-body compatibility amendment, 2026-12-01`
- **[[c56]]** `analyze-bundle` `S004 LLD revision2 context assembly: five lookups, graph incompleteness disclosed`
