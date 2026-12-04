<!-- insrc:artifact LLD-6f2afe894cbc8550-s1 -->

# LLD: STORY-6f2afe894cbc8550-s1 — Compact scratchpad typography and format date labels

## Summary

**Epic:** `compact-scratchpad-typography-format-date-labels`
**HLD base run:** `wf-1796395916052-hp7r9d`
**HLD effective hash:** `6f2afe894cbc...`

Combine compact typography/top spacing with readable date labels. Supersedes the unapproved CSS-only ISSUE-76d7af230371562a. Show entries as04, December2026 14:50 and day groups as04, December2026. Preserve canonical ISO Markdown, original timestamp wall-clock/timezone semantics and existing mutation/validation barriers.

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

**Does not apply**: Standalone Story with no built siblings.

## 2. HLD context

**Framework:** Standalone feature; no parent HLD. Supersedes unapproved ISSUE-76d7af230371562a. No shared contracts.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal

### 3.1 `formatScratchDateLabel (new)`

```typescript
formatScratchDateLabel(source: string, kind: 'day' | 'entry'): string | undefined
```

**Parameters:**
- `source: string` — Validated canonical day or entry stamp; parser owns calendar validity.
- `kind: 'day' | 'entry'` — Select day-only or full timestamp label.

**Returns:** `string | undefined` — Exact English dd, Month YYYY or dd, Month YYYY HH:mm label.

**Errors:**
- `undefined result / literal-source fallback` when Invalid/stale/unowned label mapping; no mutation.

**Preconditions:**
- Reuse validScratchDatedDay/parseScratchDatedStamp; no new timestamp grammar.

**Postconditions:**
- Use zero-padded day/hour/minute, full English month and four-digit year; e.g.04, December2026 14:50 (with spaces: '04, December 2026 14:50'). Preserve stored date/hour/minute substrings, never convert through host timezone. Omit seconds, milliseconds and offset in display only.
- No Date.now, source writes, mutation or network. Invalid source returns undefined. New helper belongs in proposed vscode-plugin/src/panels/scratch-date-labels.ts.

### 3.2 `ScratchDatedView friendly-label presentation`

```typescript
projectDateLabels(document: ProseNode, shape: ScratchDatedShape): ScratchDateLabelProjection | undefined
```

**Parameters:**
- `document: ProseNode` — Exact immutable document identity.
- `shape: ScratchDatedShape` — Current validated dated shape and source header intervals.

**Returns:** `ScratchDateLabelProjection | undefined` — Pane-owned immutable label table; undefined means literal source fallback.

**Errors:**
- `undefined result / literal-source fallback` when Invalid/stale/unowned label mapping; no mutation.

**Preconditions:**
- Only validated top-level day/entry headers from current dated shape; never marker-looking content inside Undated, code, quotes or body headings.
- Reuse existing yielded dated presentation rebuild and cancellation; no new full-document validation per keypress.

**Postconditions:**
- Render selectable noneditable label spans using owned widgets and hide only their canonical header text in presentation; keep original heading nodes/content and source byte serialization unchanged. Preserve heading semantics and expose formatted text once to accessibility; hidden ISO spans aria-hidden, not a second readable label.
- Keep labels in both locked/unlocked modes; existing guard still prevents metadata edits. Retain collapse buttons/counts and Undated label. New dated entry keeps original capture/order behavior.
- On stale/failure/invalid shape atomically clear labels and mapping, show raw source and existing diagnostic; never publish a half-formatted table.
- Use textContent for labels; no innerHTML or user-driven CSS content.

### 3.3 `Find display-label integration`

```typescript
projectScratchFind(document: ProseNode, options: { current(): boolean; now?: () => number; yieldWork?: () => Promise<void>; dateLabels?: ScratchDateLabelProjection }): Promise<ScratchFindProjection>
```

**Parameters:**
- `document: ProseNode` — Canonical document being searched.
- `options: { current(): boolean; now?: () => number; yieldWork?: () => Promise<void>; dateLabels?: ScratchDateLabelProjection }` — Existing bounded projection scheduling with exact matching label table.

**Returns:** `Promise<ScratchFindProjection>` — Visible text projection whose date segments map to formatted label offsets and source heading ownership.

**Errors:**
- `ScratchFindSuperseded` when Document/display generation no longer current; cancel projection.
- `Existing Find unavailable state` when Projection/worker bounds or renderer fail; keep query/retry.

**Preconditions:**
- Label table must match exact document identity and display generation; never reuse against another document.

**Postconditions:**
- Extend pane-private segment/target kind with date-label, carrying heading owner and display offsets. Emit formatted visible heading text once in place of raw ISO only for owned valid labels. Find matches the visible date text, including English month names. Do not add hidden ISO aliases or duplicate matches; raw ISO queries still work only in literal fallback/source view.
- mapScratchFindRange maps date-label matches into label text ranges, not equal-length PM text offsets. Find view paints/reveals label spans, expands owning collapsed day through existing authorization and preserves focus/selection. Offset-at-position, caret anchors and viewport windows map atomically via source heading intervals.
- Publish a display generation with the label table. A label-table change on the same Doc invalidates Find presentation/cache and advances the existing worker docGeneration once; late replies cannot paint a stale label. Scroll/collapse without label changes uses windows only. Worker remains plain bounded text protocol; no new daemon/IPC payload.

### 3.4 `Visible selection and copy integration`

```typescript
extractScratchVisibleSelection(range: Range, document: ProseNode, labels: ScratchDateLabelProjection): { text: string; sourceFrom: number; sourceTo: number } | undefined
```

**Parameters:**
- `range: Range` — Selection endpoints in the current pane.
- `document: ProseNode` — Snapshot whose draft/version ownership is checked.
- `labels: ScratchDateLabelProjection` — Current non-owning label map.

**Returns:** `selection | undefined` — Selected visible text with canonical ownership intervals, or refusal.

**Errors:**
- `undefined result / literal-source fallback` when Invalid/stale/unowned label mapping; no mutation.

**Preconditions:**
- Exact current document and pane; reject stale/disconnected/mixed opaque code mappings and hidden collapsed ranges.

**Postconditions:**
- Map endpoints within a date span using display UTF-16 offsets; include exactly selected formatted substring, not hidden ISO or collapse button text. Mixed label/body selections concatenate in document order with existing block separators. Source intervals provide identity/bounds, not replacement text.
- Integrate the shared extractor with explicit selection Send and text/plain copy only when selection intersects date labels; leave ordinary body/code behavior unchanged. Copy must not leak hidden ISO text. Cut/paste/edit across immutable metadata stays guarded. Send retains existing explicit click, flush, version/draft checks and failure retention; no native payload schema changes.

### 3.5 `Scratchpad compact typography`

```typescript
scratch-editor.css scoped heading and inset rules
```

**Returns:** `CSS presentation` — 20px h1,16px h2,14px h3; compact coherent h4-h6;12px top inset.

**Preconditions:**
- Keep styles scoped to .scratch-pane .milkdown .ProseMirror.

**Postconditions:**
- Use20/16/14px h1-h3,1.4 line height,600 weight; h4-h6 no larger than h3. Set top padding12px and first top-level block margin-top0. Preserve16px side gutter and existing bottom editing space/body/code/list styles.
- Theme-derived colors and monochrome icons persist. At280/320/900px and100/200% zoom titles/date labels wrap without document horizontal overflow; block handles and focus outlines remain reachable.

## 4. Data model changes

### 4.1 `ScratchDateLabelProjection (new, pane-private)` — new

One pane owns at most one current immutable table. Each table belongs to exactly one ProseNode identity and display generation; zero-to-many ordered, non-overlapping label records. Each record owns one validated canonical header source interval and a formatted UTF-16 text string; kind day or entry. Renderer, Find and selection are non-owning consumers. Rebuild replaces table atomically; stale table is never mapped into a new Doc. No persistence, public protocol, Markdown or date identity changes.

**Call sites:**
- `vscode-plugin/src/panels/scratch-dated-view.ts`
- `vscode-plugin/src/panels/scratch-find.ts`
- `vscode-plugin/src/panels/scratch-editor-webview.ts`

### 4.2 `ScratchFindSegment/Target (pane-private)` — field-modify

Add date-label kind with canonical heading owner/source interval plus display-relative offsets. Canonical PM offsets and displayed UTF-16 offsets are distinct. Existing text/code/caption semantics remain. Consumers validate document+display generation before publishing/painting; fallback table omission preserves raw projection.

**Call sites:**
- `vscode-plugin/src/panels/scratch-find.ts`
- `vscode-plugin/src/panels/scratch-editor-webview.ts`

## 5. Diagrams

- [Component dependencies](./component-dependency.html)

## 6. Error paths

**Error cases**

- **Invalid/stale/failed dated projection or label mapping** (recoverable)
  - Detection: Existing shape validity, Doc identity, source interval validation and display generation checks.
  - Response: Atomically drop labels, reveal raw canonical metadata and clear dependent date Find paint. Keep note visible and existing diagnostics; later valid projection may recover.
  - User impact: No source change or false formatted timestamp; temporary literal fallback.
- **Stale Find reply or source replacement during reveal/copy/Send** (recoverable)
  - Detection: Doc, query, worker and display generation mismatch; pane/source epoch changes.
  - Response: Reject stale mapping, cancel reveal, rebuild against current table. Refuse stale Send with existing retained-selection diagnostic.
  - User impact: Retry without hidden content or cross-document text leakage.
- **Find projection bound or label rendering failure** (recoverable)
  - Detection: Existing bounded worker/projection errors or renderer failure.
  - Response: Keep source visible; retain query and explicit retry. Never bypass size bounds or render untrusted HTML.
  - User impact: Search may be unavailable with actionable status; editing/recovery integrity remains.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| 2026-12-04T14:50:59.999+05:30 on a computer in a different timezone | 04, December 2026 14:50. Source/calendar day/wall-time stay unchanged; no rounding or host timezone conversion. |
| Day group2026-12-04; entry at midnight; years0000/0099/9999; leap day | Day04, December2026 with spaces; entry00:00 in24-hour format. Validate via current parser; pad year4digits and day2. Correct Gregorian validity. |
| Entry labels truncate seconds, so two original stamps share one displayed minute | Keep two independent records keyed by source interval/Doc, preserve original order and identity; never deduplicate entries. |
| Legacy/Undated body includes example ISO-looking headings; invalid edited metadata | Only confirmed canonical metadata is formatted. Literal examples/invalid source remain untouched; Undated name unchanged. |
| Find forDecember,14:50 or complete formatted label | Match visible labels exactly once per visible occurrence, count hidden-day contents through existing full-note index and reveal only authorized target. No hidden ISO aliases. Existing canonical-ISO heading query expectations change intentionally to visible-text expectations; literal fallback remains searchable raw. |
| Partial date-label selection or selection spanning label and body | Copy and explicit Send contain exactly selected visible formatted text and body separators, no hidden ISO or control labels. No automatic Send. Empty/stale/disconnected mapping refuses safely. |
| Locked/unlocked notes, collapse, IME composition, Undo/Redo, replace/rollback | Labels never mutate document, selection/history or timestamp identity. Body editing/IME and canonical serializer unchanged. Collapsed-label reveal follows current cancellation barriers. |
| 280/320/900px,200% zoom, long title, high-contrast theme and many dated headings | Compact readable hierarchy and12px inset;16px gutter preserved; labels wrap, no document overflow, handles/focus outlines reachable. Reuse yielded dated projection and cancellation; no new per-key full validation. |

**Invariants to preserve**

- Canonical timestamp text, parsed instant/offset, chronological ordering and serializer remain authoritative. [[c3]]
- Visible date label offsets are not canonical source offsets; Find and selection must use explicit mappings. [[c4]]
- Selection Send remains an explicit clicked action bound to current source version/sequence and validation barriers. [[c5]]
- Existing toolbar placement, theme icon styling,16px horizontal gutter and host-confirmed lock/dated behavior remain. [[c8]]

## 7. Test strategy

**Test framework:** `Existing Node/tsx tests, actual Crepe/Chromium browser fixtures and repository-owned coordinator on Node22.22.1+. Extend existing dated/Find/toolbar suites and add formatter/projection tests. Preview rendering is design evidence only; no production implementation or runtime qualification claimed.`

**Test levels**

- **unit** — Prove deterministic lossless-source formatting and identity-safe mapping.
  - Subjects: `ScratchDateLabelFormat`, `ScratchDateLabelProjection`
  - Fixtures: `Exact formatting for English month names, day/year zero padding,24-hour00/23 times, offset ±14:00, leap days and invalid values; host timezone matrix must not change labels.`, `Duplicate displayed minutes remain separate source owners; Doc identity/generation mismatch refuses; body/Undated examples remain literal; canonical bytes/digest unchanged.`
- **integration** — Prove display text works with actual editor, Find, copy and explicit Send.
  - Subjects: `ScratchDateLabelEditor`, `ScratchDateLabelFind`, `ScratchDateLabelSelection`
  - Fixtures: `Actual Crepe locked/unlocked view: formatted labels visible, raw ISO not displayed/announced twice, document identity/serialization/history unchanged; metadata editing guarded; source replacement/invalid/stale projection recovers correctly.`, `Find formatted month/HH:mm/full labels, cross-label boundaries, collapsed day reveal, duplicate-minute counts, stale generation/query replies and cancellation. Change old canonical timestamp-heading expectations intentionally; no hidden aliases/double counting. Assert worker scans only on source/label changes, windows for viewport/collapse.`, `Trusted pointer/keyboard selection and copy events: partial label, whole label and mixed body/label; exact visible text, no control labels or hidden ISO. Actual explicit Send payload, unchanged native schema, stale source/refusal/failure retention, no automatic messages.`
- **integration** — Prove compact geometry and existing scratchpad regressions.
  - Subjects: `ScratchCompactDateLayout`, `ScratchDatedRegression`
  - Fixtures: `Mounted browser computed h1/h2/h3 sizes20/16/14px,12px first-block inset including empty statuses,16px horizontal padding, coherent lower headings, unchanged body/code/list typography. Long titles/date labels wrap at280/320/900px and100/200% zoom without document overflow; block-handle hit tests and theme/focus colors.`, `Run existing toolbar, dated view/creation/guard/Find, source/history/lock/refusal, source-worker/rollback and explicit Send regressions under owned coordinator. Retain original date bytes when editing a body and across save/reopen.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `ScratchCompactDateLayout` |
| `ac2` | `ScratchDateLabelFormat`, `ScratchDateLabelEditor` |
| `ac3` | `ScratchDateLabelProjection`, `ScratchDatedRegression` |
| `ac4` | `ScratchDateLabelFind`, `ScratchDateLabelSelection` |

## 8. Migration

**State before:** Completed toolbar Story provides persistent search and16px horizontal gutter, while default headings/top spacing remain large and canonical ISO metadata is displayed literally. Unapproved ISSUE-76d7af230371562a proposed CSS-only compactness.

**State after:** One same rich scratchpad view has20/16/14px title/day/entry text and12px top inset. Confirmed dated metadata appears as English dd, Month YYYY [HH:mm], with original ISO source retained. Search/copy/Send use mapped visible labels and current-source ownership. This LLD replaces the unapproved CSS-only proposal.

**Zero downtime:** no — **Data rewrite:** no

**Steps**

1. Present this combined LLD and both generated/clean previews; obtain human approval. Then author the triage-routed plan with formatter/projection, editor+Find+selection integration, and validation tasks. — ↩ rollbackable
2. Implement only approved tasks via build admission. Add pure formatter/projection and CSS integration; keep serializers/metadata guards and native schema unchanged. Validate under owned coordinator and inspect actual rendered UI separately from mocks. — ↩ rollbackable
3. Present validated BUILD for human approval, then package/install local extension and verify bytes. Window reload activates new projection; no daemon restart or note conversion. — ↩ rollbackable

**Backward compat:** Canonical date format, full precision/offsets, ordering, original edited dates, Markdown bytes, validation, recovery and IPC remain compatible. Visible Find heading text intentionally follows formatted labels; no hidden ISO alias matches while formatting is active. Literal/invalid fallback searches raw source. Reverting extension removes presentation only and needs no data rollback.

## 9. Alternatives considered

### 9.1 a1: Document-bound display projection — **CHOSEN**

Keep ISO source and render compact formatted date labels with explicit source/display mapping.

Add a pure validated English date formatter and pane-private immutable label records tied to exact ProseMirror document identity/source intervals. Reuse dated presentation decorations to hide only confirmed canonical metadata text and expose selectable formatted labels. Integrate the same records with Find mapping and selection extraction; keep canonical Markdown and guard/history engines unchanged.

### 9.2 a2: Rewrite headings to friendly dates

Store the human-friendly format in Markdown.

Replace canonical ISO headings with friendly date strings and teach the dated parser, validation and ordering to accept the new serialization.

**Rejected because:** Requires persistent data migration and loses timestamp source compatibility.

### 9.3 a3: CSS-generated labels only

Overlay friendly text without adapting search or selection.

Use generated CSS content or ad-hoc DOM replacements to display pretty dates while leaving canonical search and selection mappings untouched.

**Rejected because:** Breaks visible-text Find/selection mapping.

## 10. UX

- [UX mock](./ux-mock.html)

## 11. References

- **[[c1]]** `stakeholder` `User feedback in this chat`
- **[[c2]]** `code` `vscode-plugin/src/panels/scratch-dated-view.ts:159-169`
- **[[c3]]** `code` `vscode-plugin/src/panels/scratch-dated-model.ts:47-60`
- **[[c4]]** `code` `vscode-plugin/src/panels/scratch-find.ts:157-241`
- **[[c5]]** `code` `vscode-plugin/src/panels/scratch-editor-webview.ts:676-679`
- **[[c6]]** `code` `vscode-plugin/src/panels/scratch-editor.css:18`
- **[[c7]]** `prior-artifact` `docs/standalone/compact-scratchpad-headings-top-spacing-E2026120476d7af23/ISSUE.md`
- **[[c8]]** `prior-artifact` `docs/standalone/refine-scratchpad-toolbar-document-spacing-E20261204f28801d8/S001/BUILD.md`
