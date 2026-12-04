<!-- insrc:artifact PLAN-6f2afe894cbc8550-s1 -->

# Plan: STORY-6f2afe894cbc8550-s1

## Summary

**Epic:** `compact-scratchpad-typography-format-date-labels`
**LLD run:** `wf-1796395916052-hp7r9d`
**LLD effective hash:** `6f2afe894cbc...`

Build compact scratchpad headings and readable date labels while retaining exact original ISO timestamps. Establish shared label mappings before enabling formatted display so Find, copy and explicit Send agree with what the user sees. Finish with actual editor geometry, source/rollback and safety regressions; human BUILD approval remains a separate gate before packaging/install.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: Standalone Story with no built siblings.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Add deterministic date formatting and label records | M | — | — | unit: ScratchDateLabelFormat; unit: ScratchDateLabelProjection | [[c1]] [[c5]] [[c6]] |
| 2 | **`t2`** Map Find results to friendly date labels | M | — | `t1` | integration: ScratchDateLabelFind | [[c2]] [[c5]] [[c6]] |
| 3 | **`t3`** Extract visible date selections for copy and Send | M | — | `t1` | integration: ScratchDateLabelSelection | [[c3]] [[c5]] [[c6]] |
| 4 | **`t4`** Enable formatted headings and compact editor spacing | M | — | `t1`, `t2`, `t3` | integration: ScratchDateLabelEditor; integration: ScratchCompactDateLayout | [[c1]] [[c2]] [[c3]] [[c4]] [[c5]] [[c6]] |
| 5 | **`t5`** Qualify date-label UX and scratchpad compatibility | M | — | `t4` | integration: ScratchDatedRegression; integration: ScratchDateLabelFind; integration: ScratchDateLabelSelection; integration: ScratchCompactDateLayout | [[c4]] [[c5]] [[c6]] |

### 2.1 TASK-6f2afe894cbc8550-s1-t1 — Add deterministic date formatting and label records

Implement the proposed pure formatter and immutable Doc-bound label projection foundation, reusing existing dated parsing and header ownership. Do not enable visual label replacement yet.

**Acceptance checks:**
- Entry output exactly '04, December 2026 14:50'; day output '04, December 2026'. English month, zero-padded day/year/hour/minute,24-hour time and no displayed seconds/offset. Preserve source wall-time across host TZ values; invalid input returns undefined.
- Records reference exact Doc identity, source header intervals and display text, preserve distinct entries with identical displayed minutes, and exclude Undated/body/code examples. Reuse yielded/cancellable projection scheduling; no new full-document validation per key.
- Canonical Doc/source/digest unchanged; unit tests cover boundary years, leap/calendar validity, offsets and stale/invalid mapping.

### 2.2 TASK-6f2afe894cbc8550-s1-t2 — Map Find results to friendly date labels

Add optional date-label segments and source/display offset mapping to existing Find projection, client freshness and view paint/reveal paths. Keep default behavior unchanged until a current label table is supplied.

**Acceptance checks:**
- Find emits formatted label text once instead of hidden ISO source for confirmed labels, with exact heading ownership and display-relative UTF-16 offsets. Existing text/code/caption segments and literal fallback remain compatible.
- Doc/display generation changes invalidate cached projection and worker freshness once; stale replies cannot paint/reveal labels. Collapse/scroll-only changes use windows without new source scans.
- Friendly date month/time/full-label queries count and highlight correct occurrences, including collapsed-day reveal and duplicate-minute entries. No hidden ISO aliases or double counting; existing raw timestamp expectations updated only when formatting is enabled.
- Keep display generation stable when Doc identity and label ownership/text are unchanged, including equivalent table allocation during collapse or layout rebuild; observe worker scan counts to prove it.

### 2.3 TASK-6f2afe894cbc8550-s1-t3 — Extract visible date selections for copy and Send

Add reusable source/display-aware selection extraction and date-intersecting copy handling behind the label-table boundary. Preserve existing ordinary body/code selection and native Send payload.

**Acceptance checks:**
- Partial/whole date selections and mixed label/body ranges produce exactly visible selected text and expected block separators, excluding hidden ISO and collapse button labels.
- Use source owner intervals plus exact Doc/generation identity for admission. Stale/disconnected/hidden mixed selections refuse; metadata edits/cuts remain guarded and unchanged body/code clipboard behavior is preserved.
- Explicit-click Send keeps flush, source version/draft checks, bounds and retained-selection failure handling. No automatic Send, persistence change, native schema change or weakened guard.

### 2.4 TASK-6f2afe894cbc8550-s1-t4 — Enable formatted headings and compact editor spacing

Atomically publish label tables to the dated view, Find and selection consumers, and apply scratchpad-local compact heading/top-spacing styles. Activate only after all consumers support the same mapping.

**Acceptance checks:**
- Locked/unlocked panes show accessible selectable noneditable friendly labels once while canonical heading nodes/text remain unchanged. Preserve collapse buttons/counts, Undated and original dates after body edits.
- Invalid/stale/failed projection clears labels and all dependent mapping atomically, displays literal source with existing diagnostics, and recovers on the next valid table; no half-formatted publication or stale reveal.
- Scoped h1/h2/h3 sizes20/16/14px with1.4 line height and600 weight; coherent compact lower headings,12px top inset and no first-block top margin. Preserve16px sides, bottom editing space, body/code/list typography and theme styles.
- Actual editor tests prove no source/history mutation and correct labels, Find, copy and Send on the integrated path.

### 2.5 TASK-6f2afe894cbc8550-s1-t5 — Qualify date-label UX and scratchpad compatibility

Run the complete targeted regression matrix and inspect actual runtime layout; retain evidence beside the approved design and prepare the validated BUILD for human approval.

**Acceptance checks:**
- Measured compact headings/top gap and preserved indentation; long title/date wrapping and no document horizontal overflow at280/320/900px with100/200% CSS zoom. Trusted block-handle hit targets, text history, date copy and explicit Send remain correct under light/dark/high-contrast token palettes.
- Existing toolbar/lock, dated creation/guard/view/Find, source/history/rollback/recovery and assets regressions pass. Only intentional visible-date text assertions change; canonical timestamp precision/order/source bytes remain verified.
- Owned Node22 coordinator tests/typechecks complete with confirmed actor closure. Critical self-review findings fixed; save runtime screenshots, logs and test mappings beside LLD. Clearly distinguish browser integration from native VS Code qualification.
- Prepare a complete BUILD evidence/approval handoff after successful validation. Human BUILD approval and subsequent local packaging/install occur after this Task's validation, never as circular prerequisites for its pass. No automatic approval, Marketplace publication, source data migration or daemon restart.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| ScratchDateLabelFormat | `t1` |
| ScratchDateLabelProjection | `t1`, `t4` |
| ScratchDateLabelEditor | `t4`, `t5` |
| ScratchDateLabelFind | `t2`, `t4`, `t5` |
| ScratchDateLabelSelection | `t3`, `t4`, `t5` |
| ScratchCompactDateLayout | `t4`, `t5` |
| ScratchDatedRegression | `t5` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/LLD.md#3-contract-details` — "Formatter and document-bound date label projection/data model."
- **[[c2]]** `prior-artifact` `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/LLD.md#3-contract-details` — "Find display-label mapping and freshness contract."
- **[[c3]]** `prior-artifact` `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/LLD.md#3-contract-details` — "Visible selection/copy/Send contract."
- **[[c4]]** `prior-artifact` `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/LLD.md#3-contract-details` — "Friendly-label dated presentation and compact typography."
- **[[c5]]** `prior-artifact` `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/LLD.md#6-error-paths` — "Error fallback, stale ownership, edge cases and preserved invariants."
- **[[c6]]** `prior-artifact` `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/LLD.md#7-test-strategy` — "All7 test subjects and following migration/approval handoff."
