<!-- insrc:artifact PLAN-2846f076fd5f785f-s3 -->

# Plan: STORY-2846f076fd5f785f-s3

## Summary

**Epic:** `linked-scratchpads-vs-code`
**LLD run:** `wf-1796020247463-kvcaff`
**LLD effective hash:** `6a3ff5cbf2ff...`

Build pane-local Find on the existing Milkdown note editor, searching live rendered text/code/captions with an independent bounded worker and precise view-only highlights. Eleven ordered tasks qualify public editor APIs first, implement projection/scan/session/presentation and keyboard ownership, then prove actual browser/native behavior and full1MiB performance while preserving completed S001/S002 source, recovery, Send and saved-search contracts. The final audit retains all required evidence and human BUILD approval; no implementation or performance success is claimed by this PLAN.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`

S001 is completed (24 tasks,42 named tests recorded) and owns the Milkdown/Crepe TextDocument editor, sc1 identity, live renderer drafts, exact-version admission, durable recovery, lock, explicit selection Send and native Save/Undo/Redo. It admits full1MiB notes/2MiB messages, stages typing immediately, performs independent configured/host validation after300ms idle, and retains accepted150ms median render/1500ms canonical-ack budgets. S003 must use live renderer document identity without serializing or flushing merely to search, introducing docChanged transactions, touching recovery or changing undo/save authority. S002 is completed (16 tasks,36 named tests), owns saved-only whole-corpus list search/ten-recents/twenty-cards and its private daemon projection, generation fences and guarded deletion. Its cross-story fixes keep menu readiness outside awaited mutation reconciliation and refuse over-bound New source before filesystem operations. S003 must not call the saved index, reopen the mutation queue or change those native/source bounds. S001/S002 prior native/timing evidence and known historical failures are not fresh evidence of S003; new browser/native and active-find performance qualification is required. No change to shared contract ownership or persistence is proposed. Planning rechecked both BUILD lifecycle heads: S001 and S002 remain completed with all24/16 tasks passing; approved S003 LLD revision1 is the input. The new work will be additive to existing pane integration, with no source/registry/recovery/daemon schema or S002 query/mutation changes. Early public API/browser qualification precedes dependence on CM view/fold/caption behavior, and both-version native plus active-find timing gates remain mandatory, not inferred from historical records.

**Sources:**
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/LLD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/BUILD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/TESTS.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/LLD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/BUILD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/TESTS.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/CROSS-STORY-FIX-QUALIFICATION.json

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Establish private find contracts and qualify public editor seams | M | — | — | unit: Find contracts reject invalid identities bounds and cross-channel messages without changing host protocols; integration: Pinned public PM CodeMirror and caption seams qualify view-only behavior and deduped dependencies | [[c1]] [[c2]] [[c5]] [[c8]] |
| 2 | **`t2`** Project live document text with exact range mappings | M | — | `t1` | unit: Live PM projection preserves Unicode inline marks structural boundaries code and caption offsets; unit: Full-bound yielding projection supersession preserves complete live content without serialization | [[c1]] [[c2]] [[c3]] |
| 3 | **`t3`** Implement bounded literal scan worker and indexed windows | M | — | `t1` | unit: Literal Unicode scan returns complete non-overlapping counts and exact offsets without regex interpretation; unit: Worker index pages windows wrap and navigation remain bounded for dense full-bound matches | [[c2]] [[c3]] [[c4]] |
| 4 | **`t4`** Own search worker lifetime and stale-result admission | M | — | `t2`, `t3` | unit: Find session rejects stale Doc query worker and navigation generations through timeout Retry and close; integration: Fixed local find worker boots under production CSP and releases owned resources without host calls | [[c2]] [[c4]] [[c5]] |
| 5 | **`t5`** Render view-only prose and caption highlights | M | — | `t2`, `t4` | integration: Prose and caption highlights remain precise view-only and viewport-bounded on actual live editor; integration: Caption highlight fallback scroll resize and stale-generation cleanup preserve source and selection | [[c2]] [[c3]] [[c4]] [[c6]] |
| 6 | **`t6`** Highlight and reveal real folded CodeMirror matches | M | — | `t1`, `t2`, `t4` | integration: Actual nested CodeMirror folds unfold and highlight current matches while locked or editable; integration: Lazy offscreen CodeMirror ownership stale reveal and failure paths never target another pane or mutate source | [[c2]] [[c3]] [[c4]] [[c8]] |
| 7 | **`t7`** Wire find bar keyboard and pane lifecycle | M | — | `t4`, `t5`, `t6` | unit: Find bar retains pane-local query and reports complete empty searching match and unavailable states; integration: Whole-note Find keyboard IME close focus native field history Save and explicit Send ownership hold | [[c1]] [[c2]] [[c3]] [[c4]] [[c6]] |
| 8 | **`t8`** Prove production browser and cross-story regressions | M | — | `t7` | integration: Production find browser covers full corpus races windowing folded code captions and no-write invariants; integration: Affected S001 S002 editor recovery native adapter host store menu browse and deletion regressions pass | [[c3]] [[c4]] [[c5]] [[c6]] [[c7]] |
| 9 | **`t9`** Qualify trusted native Find on floor and current hosts | M | — | `t8` | live: Floor and current native VSCode prove trusted Find entry live locked results folded code and focus; live: Affected native authoring lifecycle pending actions and recovery preserve source drafts and explicit Send | [[c3]] [[c4]] [[c7]] |
| 10 | **`t10`** Qualify full-bound find and concurrent typing latency | M | — | `t9` | live: Full-bound cold warm and dense query-to-paint cohort meets approved500ms p95 with complete counts; live: Mounted150ms p95 and lazy2second match-reveal cohorts retain every slow cold and failed sample; live: Active Find preserves original full1MiB typing acknowledgement render and action recovery budgets on both hosts | [[c2]] [[c3]] [[c7]] [[c8]] |
| 11 | **`t11`** Verify final packaging compatibility and task accounting | M | — | `t8`, `t9`, `t10` | integration: Production backend extension VSIX and rollback preserve fixed local find assets source bytes and compatibility; smoke: Final11task acceptance audit maps current case source runtime corpus tool and native timing evidence | [[c1]] [[c3]] [[c5]] [[c6]] [[c7]] [[c8]] |

### 2.1 TASK-2846f076fd5f785f-s3-t1 — Establish private find contracts and qualify public editor seams

Add proposed pane-private state/identity/message types and bounds in scratch-find modules; declare directly used CodeMirror packages at installed exact versions and qualify pinned PM/CM/caption integration before relying on it.

**Acceptance checks:**
- Types define closed session/Doc/query/worker/navigation identities, state transitions and approved query/projection/index/window limits; no host protocol, source/recovery/identity or daemon changes.
- Real pinned-editor probe confirms PM docChanged=false presentation, public CM ownership discovery/config.extensions, foldedRanges/unfoldEffect and locked-mode effect-only updates; confirm precise owned-caption highlight/overlay route. No private nodeview.cm access or synthetic heading-fold substitute. Failure blocks dependent work.
- Direct dependency/lock declarations reuse already-installed exact CM versions with one deduped compatible runtime; both host/webview typechecks and existing pane bootstrap remain clean.

### 2.2 TASK-2846f076fd5f785f-s3-t2 — Project live document text with exact range mappings

Implement the proposed live PM projection/mapping in scratch-find.ts, yielding within the approved work slice and retaining exact immutable Doc ownership.

**Acceptance checks:**
- Project headings/prose/list/table/link labels, literal code including folded/lazy text and visibly owned captions; adjacent inline marks remain searchable. Preserve structural/hardbreak/atom boundaries and exact PM/code/caption UTF16 offsets.
- Exclude source-only URL/path/alt/formatting and generated math output exactly as approved. No DOM-wide text dump, Markdown serialization, host snapshot, saved index or native file read.
- <=4ms yielding projection slices and latest-Doc publication guards cover full admitted1MiB without content truncation; validate the2MiB UTF8 projection bound and cancel superseded work without stale count/highlights.

### 2.3 TASK-2846f076fd5f785f-s3-t3 — Implement bounded literal scan worker and indexed windows

Add proposed scratch-find-worker.ts fixed-code literal Unicode scanner, compact full index and bounded viewport/navigation queries.

**Acceptance checks:**
- Escape all query metacharacters; fixed gu Unicode case-insensitive non-overlapping literal semantics with exact returned UTF16 ranges, preserved whitespace and no locale/NFKC/accent transformations. Empty query does not match every position; reject newline/NUL/>4096UTF8bytes visibly.
- Complete exact counts and all matches remain navigable at full1MiB, including dense1-character cases. Uint32 pages<=16MiB, scan envelope<=4MiB, projection<=2MiB; retain only latest index and release superseded data, without silently clipping counts.
- Window/move requests return<=1000 viewport matches plus current in<=32KiB validated response; exact index/caret anchor/wrap semantics and generation/request IDs. No full rescan on scroll/navigation and no native/network/LLM capability.

### 2.4 TASK-2846f076fd5f785f-s3-t4 — Own search worker lifetime and stale-result admission

Implement proposed pane find client/session scheduling and fixed local worker packaging using existing trusted browser-worker asset/CSP conventions.

**Acceptance checks:**
- One active scan plus latest desired snapshot,75ms query debounce/100ms document idle, exact live Doc/query/worker/session identity and latest navigation/request guard before publication or asynchronous reveal. Immediately invalidate count/highlights on docChanged; metadata-only changes do not rescan.
- Worker creation/readiness/error/messageerror/protocol refusal/2s timeout produces unavailable plus Retry, never false no-match. No fallback disk/index scan or validation-worker reuse. Close terminates/revokes worker and clears projection/index/results and pending ownership while the last query string remains local to the live pane for reopen; disposal clears it too. All late effects drop.
- Bundle only fixed local code under existing connect-src none/worker policy. No query/note interpolation into HTML, new host message or feature-wide source size reduction. Same-file panes have independent sessions.

### 2.5 TASK-2846f076fd5f785f-s3-t5 — Render view-only prose and caption highlights

Implement proposed PM presentation and exact owned-caption highlight/overlay paths in scratch-find-view.ts using bounded viewport windows.

**Acceptance checks:**
- Use a pane-owned PluginKey and metadata/decorations only: no document/attribute/selection steps, history entry, draft staging/validation or automatic Send. The viewport match window plus current stays bounded with distinct accessible current/all-match styling.
- Map adjacent inline mark ranges and owned caption offsets exactly. Precise CSS Highlight path or documented pane-owned pointer-events:none rectangle overlay outside editorRoot; no wrapping/replacing caption nodes. Validate caption equality and current identity before rendering.
- Throttle viewport/resize/layout refresh with no scan; clear stale highlights/count immediately after doc change, close, error or disposal. Scroll current prose/caption into view accounting for sticky controls without stealing query focus.

### 2.6 TASK-2846f076fd5f785f-s3-t6 — Highlight and reveal real folded CodeMirror matches

Integrate proposed public CodeMirror StateField/ViewPlugin for code highlights and current-match unfold/scroll, retaining opaque/lazy nodeview ownership.

**Acceptance checks:**
- Use only the owning PM nodeDOM and public CM discovery/configured extension registration; require exact live code text equality and validate code-relative ranges. PM inline decorations alone are not evidence of code highlighting.
- Count folded/lazy content from PM and unfold every existing folded range hiding/intersecting the target via public effects. Bound lazy-view initialization/reveal waits and recheck Doc/query/navigation/lifetime after every await; preserve locked/editable mode, selection and query focus.
- Mounted and offscreen/nested-fold source scenarios must work in actual pinned editor; genuine mapping/reveal failure becomes unavailable/Retry, not successful navigation or a skip. Never add heading folding, use vendor private fields or mutate source to reveal.

### 2.7 TASK-2846f076fd5f785f-s3-t7 — Wire find bar keyboard and pane lifecycle

Integrate proposed local model/views before ScratchEditorPane editor creation, adding Find toolbar entry, accessible query/count/navigation/close/retry states and theme-responsive styles.

**Acceptance checks:**
- Ctrl/Cmd+F from note/inner CM/find targets opens whole-note Find; pointer Find works. Close clears highlights/index and terminates worker but retains the last query string for reopening in the same live pane; only disposal/reload clears that string. Count/current wrap, empty/searching/ready/no-match/unavailable wording and disabled navigation match approved UX.
- Enter/ShiftEnter navigate, Escape closes/restores still-live invoking focus, Tab uses accessible controls; IME owns composing keys until compositionend. Existing native textbox Undo/Redo, picker/recovery fields and S001 Ctrl/Cmd+S barrier remain correct.
- Activation hides ordinary Send/capture without cancelling already submitted explicit Send. Programmatic highlights/reveal never select text or expose Send; later genuine note selection preserves normal behavior. Find requests no flush, native write, lock transition, source serialization or saved-index query.
- Handle initialization/failure, docChanged replacement/undo/redo, two panes, lock/delete and teardown with latest-generation guards. Controls wrap at narrow widths and remain visible/focusable under light/dark/high contrast; relevant generated UX remains aligned.

### 2.8 TASK-2846f076fd5f785f-s3-t8 — Prove production browser and cross-story regressions

Extend actual production Chrome/Milkdown/CM fixtures for find behavior and run affected existing S001/S002 host/browser regression coverage.

**Acceptance checks:**
- Actual production bundle proves unsaved/locked/editable PM/code/caption matching, exact counts beyond1000visible marks, wrap/clear/close, Unicode/boundaries, real nested/lazy CM folds and caption fallback; zero source write/draft/validation/history/Send effects for view-only actions.
- Exercise stale/reordered worker/window/reveal replies, errors/timeouts/Retry, two panes, external replace, Undo/Redo, IME and native form keyboard ownership. Retain all source-byte, live-version/sequence, focus, range and message assertions; fake DOM alone cannot pass editor behavior.
- Run affected editor state/idle/native adapter/recovery/Send, host/store/menu/list/browser/deletion regressions to preserve completed S001/S002. Both TS configs, local CSP, fixed worker loading and fixture-only instrumentation boundaries pass.

### 2.9 TASK-2846f076fd5f785f-s3-t9 — Qualify trusted native Find on floor and current hosts

Extend existing private-display owned VSCode fixtures with S003 and affected authoring/lifecycle/recovery/keyboard paths, executed serially on both supported targets.

**Acceptance checks:**
- Non-skipped actual floor/current native runs prove whole-note Ctrl/Cmd+F from PM and inner CM, live locked/unsaved counts/navigation, real folded/lazy code, Escape/focus, IME/form ownership, pending Save/Undo/Redo/lock/Send and no automatic context.
- Affected S001/S002 authoring, pending/dirty/recovered draft deletion, reload/recovery/multipane and delayed/interrupted authority paths still preserve all source/draft bytes; no source-size, lifecycle or qualification relaxation.
- Use private Linux displays only; record actual source/runtime/tool/corpus/version hashes and confirmed owned-process cleanup, preserving every failed attempt. Synthetic meta-key checks do not claim native macOS/Windows qualification.

### 2.10 TASK-2846f076fd5f785f-s3-t10 — Qualify full-bound find and concurrent typing latency

Run the approved cold/warm/dense full1MiB find/navigation measurements and S001 typing/action clocks with Find active on both native hosts after lifecycle qualification.

**Acceptance checks:**
- Full1MiB prose/code/caption/Unicode/long-line/dense1-character/zero-match and4096-byte-query corpora retain complete counts. Cold/warm query-to-painted count/current-highlight p95<=500ms includes75ms debounce/projection/worker/2RAFs; mounted navigation p95<=150ms and lazy reveal<=2s reported separately.
- With active Find and repeated query/navigation preserve <=150ms median trusted-keystroke-to-render and<=1500ms ordinary p95/latest sustained/burst/resumed canonical acknowledgement, unchanged300ms idle and explicit-action clocks; retain pending Save/Undo/Redo/lock/Send and interruption recovery.
- Both floor/current complete unchanged workloads with no smaller note bound, omitted cold/slow/missing samples, skip or substituted baseline. Record per-clock identity, source/runtime/tool/corpus hashes, index/window resource bounds and owned cleanup; retain every failure. If a target fails, stop for correction/requalification rather than revise acceptance silently.

### 2.11 TASK-2846f076fd5f785f-s3-t11 — Verify final packaging compatibility and task accounting

Produce final backend/extension/VSIX and case-level acceptance audit, retaining source-preserving additive upgrade/rollback and current qualified assets.

**Acceptance checks:**
- All11tasks have acceptance evidence and complete mapped named-test results; ac1-ac3 map to actual current source/runtime/tool/corpus and required native/timing outcomes, with no skipped mandatory cases. Historical S001/S002 evidence is not relabelled S003.
- Production VSIX contains local fixed find worker and required assets, pinned compatible CM runtime and no fixture instrumentation; both TS configs/builds, CSP and offline/additive/older-daemon compatibility pass. Plain note/recovery bytes and shared IPC unchanged; revert extension assets with no data migration.
- Generated UX/sequence still render and match final implementation; maintain structured definitions through the workflow if behavior/relationships change. BUILD summary starts 'Epic impact:' and names S001/S002; record actual platform/evidence limits and do not call disabled reviews.
- Commit implementation and qualification evidence before final handoff; commit final tool-generated validation/approval records after the gate writes them. Do not require a newly generated gate timestamp to be committed before the same gate can finish. Human BUILD approval and completion remain separate.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| Literal Unicode matching and PM projection preserve offsets, inline-mark adjacency, structural boundaries, caption scope and exact full counts. | `t2`, `t3` |
| Session worker epoch Doc identity query and navigation generations reject stale results; bounded pages windows envelope validation timeout Retry and disposal release owned resources. | `t1`, `t3`, `t4` |
| Real production Milkdown/CodeMirror and owned-caption highlighting works on live unsaved text with locked/editable count wrap zero-match clear close and no source draft validation Send or undo changes. | `t5`, `t6`, `t7`, `t8` |
| Real folded/nested CodeMirror ranges and lazy offscreen views reveal the current match through public effects without source private-field or selection changes; unsupported precise highlight/reveal blocks rather than skips. | `t1`, `t6`, `t8`, `t9` |
| Find query keyboard and IME preserve native field history S001 Save barrier click-only Send focus lifecycle and S002 saved-list/query/menu/deletion behavior. | `t7`, `t8`, `t9` |
| Production browser CSP worker packaging host/webview typechecks and VSIX include the fixed find worker and exclude fixture instrumentation. | `t1`, `t4`, `t8`, `t11` |
| Supported-floor and current native VSCode on private Linux displays prove Ctrl/Cmd+F dispatch focus count navigation folded code locked/live drafts Escape IME/native form ownership Save Undo Redo recovery and no automatic Send. | `t9` |
| Full1MiB adversarial/dense matches and code/prose/caption notes qualify cold/warm query-to-paint p95<=500ms and mounted-match navigation p95<=150ms; separately report lazy reveal<=2s with no omitted cold slow or failed samples. | `t10` |
| With Find active and repeated query/navigation at full1MiB retain S001<=150ms median trusted-keystroke-to-render and<=1500ms ordinary p95/latest burst sustained/resumed canonical acknowledgement including unchanged300ms idle; preserve pending Save/Undo/Redo/lock/Send and process-interruption recovery. | `t9`, `t10` |
| Final acceptance evidence maps ac1-ac3 to current actual source/runtime/tool hashes with no skipped mandatory cases; S001/S002 historical evidence is labelled and production assets are offline additive and reversible. | `t11` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#3-contract-details` — "Existing ScratchEditorPane API and pane-private live Find, no new shared contract or host bridge."
- **[[c2]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#4-data-model-changes` — "Live immutable PM projection/offset mappings, complete literal Unicode match index, approved scope and all query/projection/index/window limits."
- **[[c3]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#6-error-paths` — "Generation/lifetime/worker/reveal failures, exact no-write/no-validation/Send/native ownership invariants, caption fallback and keyboard/IME edges."
- **[[c4]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#4-data-model-changes` — "Independent worker/session scheduling, stale scan/window/navigation suppression, PM/CM view-only and existing folded/lazy reveal constraints."
- **[[c5]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#8-migration` — "Pinned direct CM dependencies, fixed local worker/CSP packaging, reversible extension-only rollout without source or recovery migration."
- **[[c6]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#10-ux` — "Same-pane Find entry/bar, count/navigation/close/retry states, live rendered-text scope and accessible wrapping controls; generated UX source remains authoritative."
- **[[c7]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#7-test-strategy` — "Ten unit/integration/live/smoke subjects including actual browser/native floor/current, full1MiB find and preserved S001 typing clocks."
- **[[c8]]** `analyze-bundle` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/DESIGN-SELF-CHECK.json` — "Completed design analyzer plus direct pinned public PM/CM/caption/fold/API verification, current source recheck and disclosed graph/runtime qualification limits."
