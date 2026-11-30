<!-- insrc:artifact PLAN-2846f076fd5f785f-s3 -->

# Plan: STORY-2846f076fd5f785f-s3

## Summary

**Epic:** `linked-scratchpads-vs-code`
**LLD run:** `wf-1796060017443-9zq15n`
**LLD effective hash:** `1fae0a716ee6...`

Complete the existing S003 build under approved LLD6/HLD7 with one consolidated repair and qualification scope. Preserve implemented serializer/proof/renderer protections, fix all four reproduced Find interaction defects, correct observation/paint evidence, and choose a latency correction only after bounded attribution. Keep11taskIDs, completed tasks1-9 and31existing namedtests; append five task10groups for36total. Task11 follows actual task10pass and binds the final real package to qualified assets; no original size, workload or latency limit changes.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`

Epic impact: S001 BUILD69 completes24tasks/42namedtests and owns canonical TextDocument/sc1, configured Markdown fidelity, exact-version source/proof authorization, renderer/native independent validation,300ms typing-gap scheduling, native actions/conflict/delete and durable copyable recovery, explicit click-only bounded Send. Retain9958e07ab shared configured default-text repair and existing renderer retirement/accepted-pin control corrections; no new source/proof/host authority change. S002 BUILD47 completes16tasks/36namedtests and owns saved-only indexing/read-model,10menu/20list/3linepreview/title caps, guarded deletion, nonblocking menu delivery and final1MiB creation bound; Find neither indexes nor mutates saved lists. S003tasks1-9 remainpassed, task10BUILD20failed and task11notadmitted. Full review found four concrete Find interaction bugs in private controller/bar/pane/reveal seams, not a reason to replace shared editor/validation owners. Current1.148 diagnostic native3suites/133Find/40typing and71existingtests pass; original floor952/989ms remains unresolved. Completed analyzer probes and direct call sites/reproductions are preserved; all23 reviewed code hashes still match. Graph CALLS coverage was incomplete, so callers are supplemented by scoped grep, not inferred absent. HLD7 remains adequate for private Find work; changing shared native/proof/daemon boundaries is outside this revision. PLAN4 preserves tasks1-9 verbatim and all11 IDs/titles/order/dependencies/sizes. Only task10/11 scope/checks and five new task10groups change. Approved LLD6/HLD7 are the source of truth; code still matches the full-review source and no production correction has yet been applied.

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
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/CONSOLIDATED-DESIGN-SELF-CHECK.json

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Establish private find contracts and qualify public editor seams | M | approved r1 | — | unit: Find contracts reject invalid identities bounds and cross-channel messages without changing host protocols; integration: Pinned public PM CodeMirror and caption seams qualify view-only behavior and deduped dependencies | [[c1]] [[c2]] [[c5]] [[c8]] |
| 2 | **`t2`** Project live document text with exact range mappings | M | approved r1 | `t1` | unit: Live PM projection preserves Unicode inline marks structural boundaries code and caption offsets; unit: Full-bound yielding projection supersession preserves complete live content without serialization | [[c1]] [[c2]] [[c3]] |
| 3 | **`t3`** Implement bounded literal scan worker and indexed windows | M | approved r1 | `t1` | unit: Literal Unicode scan returns complete non-overlapping counts and exact offsets without regex interpretation; unit: Worker index pages windows wrap and navigation remain bounded for dense full-bound matches | [[c2]] [[c3]] [[c4]] |
| 4 | **`t4`** Own search worker lifetime and stale-result admission | M | approved r1 | `t2`, `t3` | unit: Find session rejects stale Doc query worker and navigation generations through timeout Retry and close; integration: Fixed local find worker boots under production CSP and releases owned resources without host calls | [[c2]] [[c4]] [[c5]] |
| 5 | **`t5`** Render view-only prose and caption highlights | M | approved r1 | `t2`, `t4` | integration: Prose and caption highlights remain precise view-only and viewport-bounded on actual live editor; integration: Caption highlight fallback scroll resize and stale-generation cleanup preserve source and selection | [[c2]] [[c3]] [[c4]] [[c6]] |
| 6 | **`t6`** Highlight and reveal real folded CodeMirror matches | M | approved r1 | `t1`, `t2`, `t4` | integration: Actual nested CodeMirror folds unfold and highlight current matches while locked or editable; integration: Lazy offscreen CodeMirror ownership stale reveal and failure paths never target another pane or mutate source | [[c2]] [[c3]] [[c4]] [[c8]] |
| 7 | **`t7`** Wire find bar keyboard and pane lifecycle | M | approved r1 | `t4`, `t5`, `t6` | unit: Find bar retains pane-local query and reports complete empty searching match and unavailable states; integration: Whole-note Find keyboard IME close focus native field history Save and explicit Send ownership hold | [[c1]] [[c2]] [[c3]] [[c4]] [[c6]] |
| 8 | **`t8`** Prove production browser and cross-story regressions | M | approved r1 | `t7` | integration: Production find browser covers full corpus races windowing folded code captions and no-write invariants; integration: Affected S001 S002 editor recovery native adapter host store menu browse and deletion regressions pass | [[c3]] [[c4]] [[c5]] [[c6]] [[c7]] |
| 9 | **`t9`** Qualify trusted native Find on floor and current hosts | M | approved r1 | `t8` | live: Floor and current native VSCode prove trusted Find entry live locked results folded code and focus; live: Affected native authoring lifecycle pending actions and recovery preserve source drafts and explicit Send | [[c3]] [[c4]] [[c7]] |
| 10 | **`t10`** Qualify full-bound find and concurrent typing latency | L | draft r3 | `t9` | live: Full-bound cold warm and dense query-to-paint cohort meets approved500ms p95 with complete counts; live: Mounted150ms p95 and lazy2second match-reveal cohorts retain every slow cold and failed sample; live: Active Find preserves original full1MiB typing acknowledgement render and action recovery budgets on both hosts; unit: Renderer retirement releases obsolete validation while preserving the latest300ms idle deadline and bounded ownership; unit: Accepted renderer proofs remain pinned through typing and reject stale forged and replayed ticket controls; unit: Replacement readiness epoch callbacks failures and disposal settle promises and clean every owned worker listener and Blob; integration: Failed renderer proof acceptance prevents authorization and retains the staged draft; integration: Real configured workers retire obsolete computation and independently verify the full current canonical base after replacement; integration: Renderer scheduling repair preserves source native actions recovery and saved-list boundaries under production regressions; unit: Configured text serializer restores canonical whitespace escaping without mutating shared handler maps; integration: Canonical whitespace edits preserve exact live worker and native-source fidelity while unsupported transformations remain refused; integration: Live reveal authority prevents completed or cancelled scroll replay across readonly and viewport updates; unit: Mapped Find anchors preserve caption occurrences across coalesced source edits and reject lost owners; integration: IME composition blocks pointer and keyboard match navigation until query commit; integration: Exact Find shortcut modifiers preserve workbench search and native field ownership; integration: Native Find observation preserves input semantics and proves phase-bound current-match paint without focus mutation | [[c2]] [[c3]] [[c7]] [[c8]] [[c9]] [[c10]] [[c11]] [[c12]] [[c13]] [[c14]] [[c15]] [[c16]] [[c17]] [[c18]] [[c19]] [[c20]] |
| 11 | **`t11`** Verify final packaging compatibility and task accounting | M | draft r3 | `t8`, `t9`, `t10` | integration: Production backend extension VSIX and rollback preserve fixed local find assets source bytes and compatibility; smoke: Final11task acceptance audit maps current case source runtime corpus tool and native timing evidence | [[c1]] [[c3]] [[c5]] [[c6]] [[c7]] [[c8]] [[c9]] [[c10]] [[c11]] [[c12]] [[c13]] [[c15]] [[c16]] [[c17]] [[c20]] |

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

Under approved LLD6/HLD7, finish open task10 with all four confirmed private Find corrections, non-focus-mutating phase/identity/paint observation and evidence-led latency work. Retain9958e07ab canonical serializer and established proof/retirement/control/Searching behavior, exact source/native/recovery authority and all original bounds. Add five consolidated regression groups to the existing11, diagnose within a bounded sweep before changing timing, then fully requalify frozen final source on both hosts. Keep original task/issue identity and all prior failure evidence; no unconditional RAF fix or selected passing retry.

**Acceptance checks:**
- Full1MiB prose/code/caption/Unicode/long-line/dense1-character/zero-match and4096-byte-query corpora retain complete counts. Cold/warm query-to-painted count/current-highlight p95<=500ms includes75ms debounce/projection/worker/2RAFs; mounted navigation p95<=150ms and lazy reveal<=2s reported separately. Paint proof must bind requested query/Doc/request and independently expected occurrence to the actual prose/code/caption target, not just a matching count or any visible marker; capture the original two-RAF endpoint before yielding and reject same-count wrong/stale targets.
- With active Find and repeated query/navigation preserve <=150ms median trusted-keystroke-to-render and<=1500ms ordinary p95/latest sustained/burst/resumed canonical acknowledgement, unchanged300ms idle and explicit-action clocks; retain pending Save/Undo/Redo/lock/Send and interruption recovery.
- Final qualification on floor/current uses the unchanged complete workloads and bounds, with no smaller note, omitted cold/slow/missing sample, skip or substituted baseline. Record per-clock identity, source/runtime/tool/corpus hashes, index/window resource bounds and cleanup. A final mandatory target failure stops for correction. Earlier diagnostic sweeps are separately labeled, may collect independent failures, and never count as qualification or substitute for a failed target.
- Renderer facade owns zero or one current fixed child worker/Blob generation, one active run plus newest queued request and exact candidate ticket owner. On new typing retire only active obsolete UNACCEPTED work: fence ownership before cleanup/rejection; unlisten/terminate/revoke and settle promises once. Replacement lazy at next eligible run after unchanged300ms typing gap or existing explicit expedite; no workers/full validation perkeystroke, continuous maxwait, parallel replacement pool or scheduler overlap. Keep confirmed warm base when no obsolete job exists.
- Accepted ticket pins its exact child until unchanged exact canonical confirmation or existing explicit revoke/invalidate/disposal. Typing never kills accepted proof, overwrites pin or forwards another validation to pinned child. Pane requires acceptCandidate(ticket)===true before state.authorize; false delivery/ownership prevents authorization/apply and retains stagedtext. On pin release queued request must still match actual confirmed source/baseKey; never relabel stale source or manufacture intent.
- Fresh child uses new epoch/empty verifier and full real current canonical base plus immutable latestdraft/expectedintent/identity through existing separately bounded messages. Preserve all codec/fidelity/source/version/ticket verification and independent fixed native host executor. Initialization-only ready is not reused for replacement readiness; each run awaits its owned child. Old ready/result/error/finally/control cannot alter replacement state or publish proof. Startup/control/timeout/cleanup failure terminalfailclosed, no automatic retry or synchronousvalidationfallback; retain draft and copyable recovery.
- Meaningful tests cover retirement releasing obsolete promise/deadline, continuous typing and digest/current guards, initial/replacementready, workerURL/listenercleanup and partialexceptions, oldgeneration callbacks/repeatedrequestIds/forgedexacttickets, pin/typing/confirm/revoke/stalequeuedbase, rejectedaccept preventsauthorize, fullcodec coldcanonicalbase and actual browser Worker termination. Fake ports prove lifecycle only; real workers/native tests prove behavior. Existing Save/Undo/Redo/autosave/lock/Send/deletion/conflict/reload/interruption and S002savedlist/menu/store regressions rerun without authority changes.
- Preserve original T10-PERFORMANCE.json and all25attempts/finalcurrent1681.2ms failure as immutable prior evidence before recording replacement qualification. Final both-host current-runtime40trustedforegroundtypingsamples each and all cold/warm/query/navigation/code/caption/lazy/Unicode/dense1044238hits/4096bytequery cohorts rerun serially on private displays. Retain every new failure/slow/missing/skipped/timeout attempt, rawsamples and exact source/runtime/bundle/corpus/tool hashes with ownedcleanup. No timer overrides, smaller corpus, percentile exclusion, best-of retry selection or performancewaiver. Task10 remainsfailed until mandatorygatespass.
- Preserve the implemented renderer facade/proof/control and passive Searching repairs; do not redo completed tasks1-9 or reset their records. Existing normal prose spans/current overlays and redundant-PMmetadata suppression remain. Source Doc changes immediately invalidate navigation identity, retain only visibly stale Searching paint/counts and schedule without automatic reveal. New work must preserve complete existing safety/real-worker/codec tests and native action/recovery/S002 regressions. Freeze final source only after consolidated corrections and targeted tests, before the complete final safety/regression/native/performance sequence.
- New production scope is confined to the existing S003 private Find controller/model/projection/worker/view/code/bar modules and Find-specific wiring in vscode-plugin/src/panels/scratch-editor-webview.ts. Optional private observation callbacks are metadata-only/no-op by default and exception-isolated. Do not change fixed ScratchValidationClient class, scratchValidationEngine, native host/source verifier, proof/schema/codecVersion2, S001 action/recovery authority or S002 list/index/store. Retain the9958e07ab public configureScratchSchema installed default-text repair unchanged; no new serializer rewrite, public API, service, runtime flag, dependency or vendor-private patch.
- Keep scratchDocumentIntent/scratchIntentDigest/sameScratchDocument, canonical source spelling and protected spans mandatory. Preserve all current original whitespace/Unicode/CRLF/literal syntax tests and full1MiB final-escaped/2MiB wire guards; canonicalhex references remain accepted and decimal aliases/unsupported marked-edge or multiline transforms remain refused with source/copyable draft retained. No clipping, lower source cap or synchronous proof fallback.
- Repair reveal authority independently from current paint identity. A historical presentation.reveal=true cannot restart scroll on readonly/lock/viewport reapply after completion or source cancellation. Prose/caption reveal and Code asynchronous effects consult the same live current permission before every toggle/unfold/scroll and after awaits. Consume/revoke only matching live intent; preserve valid highlights without a full repaint to clear a flag. Source pointer/focus and initiating wheel/touch/source-scroll-key intent cancel reveal; do not cancel on generic programmatic scroll events or alter Send suppression. Dispose every added listener/observer.
- Retain one logical anchor through every coalesced Doc change, even while presentation is absent in Searching. Preserve surviving caption-local UTF16 occurrence plus mapped owner and existing prose/code anchors. Verify current owner/content/range and scalar boundaries; explicit bounded mapped-position/caret fallback handles deleted/replaced/changed owners. Release obsolete refs; no persistent IDs, selection transaction, source serialization or cross-pane state. Keep the already-correct rapid-navigation pending-target accumulation.
- One navigation eligibility rule is phase-ready AND not composing. Use it for pointer Prev/Next, disabled state and state transitions, including old-query completion during composition and unchanged final value. Preserve pane keyboard IME/Escape/native textbox-history guards; query publishes at compositionend. Exact Ctrl/Cmd+F excludes Shift, Alt and combined/unowned variants; Ctrl/Cmd+Shift+F passes to workbench from prose/CodeMirror/query in both lock states.
- Promote the immutable review counterexamples into durable actual tests: readonly/source-cancel replay interleaving, completed/lazy reveal and stale replies; caption index2 retention after unrelated/coalesced edits with owner-loss fallbacks; composing pointer/keyboard navigation; shortcut modifier ownership. Keep source/selection/history/native/proof/Send unchanged controls. Add separate trusted native Find edge cases under this task live evidence so original authoring/dirty-delete and133Find/40typing input fixtures are unchanged; synthetic events alone are not native IME or workbench qualification.
- Native diagnostic reads must not call Page.bringToFront, focus or replay input. Preserve existing action-mode semantics and trusted delivery; add explicit context-fenced read-only observation. Arm bounded same-renderer-clock schedule/due/fire, projection, worker post/reply, presentation/reveal/paint identity evidence before first measured input. At most64phase records and32focus/visibility transitions per sample, aggregate repeated same-identity checks and existing RAF cadence summaries; overflow is explicit failed/incomplete evidence. No note/query payload logging or added frame loop. Correlate other process clocks by identity, never subtract unrelated timestamps; profiles with timing overhead stay diagnostic only.
- Complete one instrumented diagnostic sweep on both hosts plus at most one paired original/read-only-observer comparison on the affected floor. Retain all attempts; further repetition needs a new concrete hypothesis and required observation, never another unchanged best-of try. Select a correction from the attributed S003-owned layer: late debounce with healthy frames is required before any optional same-deadline frame/timer wake; projection/worker/view/observer/environment issues need their evidenced correction. A fake timer test or fresh pass does not establish the old cause. If bounded work leaves it unverified, keep task10 blocked and present the specific residual-risk decision; no automatic override or budget waiver.
- Preserve T10-PERFORMANCE.json, T10-SCHEDULING-QUALIFICATION.json, T10-CONTROL-FAILURE-QUALIFICATION.json, T10-SEARCHING-PRESENTATION-QUALIFICATION.json, T10-WHITESPACE-QUALIFICATION.json and comprehensive-review evidence as immutable history. Record new consolidated evidence separately at docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-CONSOLIDATED-QUALIFICATION.json. The original floor952.2/989.3ms failure stays unresolved until causal evidence or an explicit residual-risk decision; current1.148 diagnostic passes are not substituted final qualification.
- After corrections/targeted tests, freeze runtime/test source; pass exact safety/real-codec/real-worker/fullbounds, then all affected offline regressions/typechecks. Run original floor authoring/actions/lifecycle plus separate new Find native edge checks, floor original133Find/40trustedtyping; current original native plus new edges, current original133Find/40typing, serial private displays. Same1MiB/2MiB/75ms/100ms/300ms and500ms queryp95/150ms mountedp95+medianrender/1500ms ordinaryp95+latestack/2s lazy gates. Retain every slow/cold/failed/skipped/timeout sample and actual source/assets/runtime/tool/corpus hashes/cleanup; any mandatory failure remains blocking.
- Commit implementation/evidence before submitting the registered task10 gate. Map all16 task10named groups and record honest live outcomes; no partial pass. Submit once and correlate task/commit/test-map with authoritative late BUILD/TESTS before retry after a300second MCP response timeout. Do not implement the separate outcome-retrieval ISSUE under this scope, call disabled reviews, auto-approve artifacts or admit task11 before an actual task10pass.

### 2.11 TASK-2846f076fd5f785f-s3-t11 — Verify final packaging compatibility and task accounting

After actual task10pass, finish the original package/compatibility/rollback and exact current36case audit. Strengthen actual Find-worker archive/byte/instrumentation assertions and bind package browser assets to the frozen qualified source; qualify packaged host-worker loading/control behavior without pretending different build wrappers are byte-identical. Preserve native/daemon/source/proof ownership and final separate human BUILD approval.

**Acceptance checks:**
- All11stabletasks retain correct history and36unique namedtests (31old+five newtask10groups); ac1-ac3 bind current case-level results and actual final source/runtime/tool/corpus hashes. Preserve completed tasks1-9; do not count duplicated labels as extra coverage or historical S001/S002 evidence as fresh S003. No mandatory skip/missing case.
- Production build, VSCE selected-file list and actual written VSIX archive explicitly contain out/scratch-editor/find-worker.js as well as editor.js/CSS, validator.js, native host validator, entrypoints and package markers. Read archive bytes, not just filenames. Compare editor/validator/Find browser asset hashes to the frozen native-qualified assets and record source/dependency closure. For packaged host-worker wrapper/target differences record them honestly and exercise actual archived worker loading/control/fidelity; do not assert byte identity with a differently wrapped fixture bundle.
- Scan every archived runtime JS entry including Find worker for the full known fault/profiling/candidate instrumentation markers (including __scratchIdleProbe, __scratchPerfWorker, __scratchFindTrace, retirement-entered, candidate-probe, Fixture accept delivery failed) and new test-only observer globals. No fixture entrypoints, raw test/source modules, cloud library provider, remote asset or unexpected external import. Local production CSP and pinned compatible editor dependency graph remain.
- Final audit uses approved LLD6 and PLAN4 with36testsubjects and current generated UX/sequence/component definitions, source/render inspection and actual code ownership. Relevant diagrams remain generated from structured definitions; no hand-authored companion references. Keep1MiB/2MiB and all latency/native/proof/selection/Send/S002 protections; no data/schema/IPC migration or deprecated IDE-fork gate.
- Package/upgrade/rollback is additive and source preserving. Same-release configured editor/worker assets, fixed native source admission, canonical reference readability and safe old-codec refusal remain; never strip references or normalize notes on open. Reverting Find assets neither rewrites note/recovery bytes nor qualifies a failed performance gate.
- BUILD summary starts Epic impact: and names S001/S002. Record all source/runtime/asset and actual archive hashes, supported-floor/current Linux evidence and unavailable-platform limits. Retain every prior failed/diagnostic result and exact pending risk decision if any. Actual task10pass precedes this task; final human BUILD approval/completion is separate.
- Commit implementation and audit evidence before handoff and final tool-generated validation/approval records after their gate writes them. A gate timestamp need not be committed before that same gate can finish. No disabled automated-review endpoint or automatic human approval.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| Find contracts reject invalid identities bounds and cross-channel messages without changing host protocols | `t1` |
| Pinned public PM CodeMirror and caption seams qualify view-only behavior and deduped dependencies | `t1` |
| Live PM projection preserves Unicode inline marks structural boundaries code and caption offsets | `t2` |
| Full-bound yielding projection supersession preserves complete live content without serialization | `t2` |
| Literal Unicode scan returns complete non-overlapping counts and exact offsets without regex interpretation | `t3` |
| Worker index pages windows wrap and navigation remain bounded for dense full-bound matches | `t3` |
| Find session rejects stale Doc query worker and navigation generations through timeout Retry and close | `t4` |
| Fixed local find worker boots under production CSP and releases owned resources without host calls | `t4` |
| Prose and caption highlights remain precise view-only and viewport-bounded on actual live editor | `t5` |
| Caption highlight fallback scroll resize and stale-generation cleanup preserve source and selection | `t5` |
| Actual nested CodeMirror folds unfold and highlight current matches while locked or editable | `t6` |
| Lazy offscreen CodeMirror ownership stale reveal and failure paths never target another pane or mutate source | `t6` |
| Find bar retains pane-local query and reports complete empty searching match and unavailable states | `t7` |
| Whole-note Find keyboard IME close focus native field history Save and explicit Send ownership hold | `t7` |
| Production find browser covers full corpus races windowing folded code captions and no-write invariants | `t8` |
| Affected S001 S002 editor recovery native adapter host store menu browse and deletion regressions pass | `t8` |
| Floor and current native VSCode prove trusted Find entry live locked results folded code and focus | `t9` |
| Affected native authoring lifecycle pending actions and recovery preserve source drafts and explicit Send | `t9` |
| Full-bound cold warm and dense query-to-paint cohort meets approved500ms p95 with complete counts | `t10` |
| Mounted150ms p95 and lazy2second match-reveal cohorts retain every slow cold and failed sample | `t10` |
| Active Find preserves original full1MiB typing acknowledgement render and action recovery budgets on both hosts | `t10` |
| Renderer retirement releases obsolete validation while preserving the latest300ms idle deadline and bounded ownership | `t10` |
| Accepted renderer proofs remain pinned through typing and reject stale forged and replayed ticket controls | `t10` |
| Replacement readiness epoch callbacks failures and disposal settle promises and clean every owned worker listener and Blob | `t10` |
| Failed renderer proof acceptance prevents authorization and retains the staged draft | `t10` |
| Real configured workers retire obsolete computation and independently verify the full current canonical base after replacement | `t10` |
| Renderer scheduling repair preserves source native actions recovery and saved-list boundaries under production regressions | `t10` |
| Configured text serializer restores canonical whitespace escaping without mutating shared handler maps | `t10` |
| Canonical whitespace edits preserve exact live worker and native-source fidelity while unsupported transformations remain refused | `t10` |
| Live reveal authority prevents completed or cancelled scroll replay across readonly and viewport updates | `t10` |
| Mapped Find anchors preserve caption occurrences across coalesced source edits and reject lost owners | `t10` |
| IME composition blocks pointer and keyboard match navigation until query commit | `t10` |
| Exact Find shortcut modifiers preserve workbench search and native field ownership | `t10` |
| Native Find observation preserves input semantics and proves phase-bound current-match paint without focus mutation | `t10` |
| Production backend extension VSIX and rollback preserve fixed local find assets source bytes and compatibility | `t11` |
| Final11task acceptance audit maps current case source runtime corpus tool and native timing evidence | `t11` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#3-contract-details` — "Existing ScratchEditorPane API and pane-private live Find, no new shared contract or host bridge."
- **[[c2]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#4-data-model-changes` — "Live immutable PM projection/offset mappings, complete literal Unicode match index, approved scope and all query/projection/index/window limits."
- **[[c3]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#6-error-paths` — "Generation/lifetime/worker/reveal failures, exact no-write/no-validation/Send/native ownership invariants, caption fallback and keyboard/IME edges."
- **[[c4]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#4-data-model-changes` — "Independent worker/session scheduling, stale scan/window/navigation suppression, PM/CM view-only and existing folded/lazy reveal constraints."
- **[[c5]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#8-migration` — "Pinned direct CM dependencies, fixed local worker/CSP packaging, reversible extension-only rollout without source or recovery migration."
- **[[c6]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#10-ux` — "Same-pane Find entry/bar, count/navigation/close/retry states, live rendered-text scope and accessible wrapping controls; generated UX source remains authoritative."
- **[[c7]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#7-test-strategy` — "Approved LLD4 test strategy retains all prior Find/native/full1MiB/scheduling subjects and adds shared-handler ownership, exact live/worker/host codec/refusal/bounds checks and explicit final-source t"
- **[[c8]]** `analyze-bundle` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/DESIGN-SELF-CHECK.json` — "Completed design analyzer plus direct pinned public PM/CM/caption/fold/API verification, current source recheck and disclosed graph/runtime qualification limits."
- **[[c9]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#3-contract-details` — "Approved LLD4 retains createScratchBrowserValidator facade, lazy unaccepted retirement, exact accepted ticket pin, positive accept beforeauthorize and independent host/client proof invariants."
- **[[c10]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#6-error-paths` — "Renderer readiness/epoch/cleanup/queue/confirm/control failure paths and fullproof failclosed recovery. Tests/migration preserve1500ms,300ms,1MiB,2MiB and currentfailedhistory."
- **[[c11]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#8-migration` — "Repair stays under existingopen task10, preserves tasks1-9/history/IDs and T10failed1681.2ms evidence, requires fresh both-host qualification and task11finalaudit beforeBUILDapproval."
- **[[c12]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#3-contract-details` — "LLD4 configureScratchSchema uses public remarkStringifyOptionsCtx, copies options/handler map, removes only text override and restores installed contextual canonical text escaping. Preserve other hand"
- **[[c13]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#7-test-strategy` — "Two approved regression subjects cover immutable configuration ownership and exact live/worker/native-source canonical whitespace fidelity with unsupported transforms refused; complete final-source bo"
- **[[c14]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#6-error-paths` — "Existing exact intent/source-spelling/protected-span checks reject marked/newline transformations and decimal aliases; preserve canonical source and copyable draft. Escaped UTF8 overflow remains refus"
- **[[c15]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#8-migration` — "Approved HLD7/LLD4 permit only open task10 shared configured serializer compatibility repair; preserve task IDs/history/failures, require separate PLAN/build gates and current two-host qualification, "
- **[[c16]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#3-contract-details` — "Approved LLD6: complete private Find reveal/anchor/IME/shortcut repair and evidence-led timing scope; old shared authority retained."
- **[[c17]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#7-test-strategy` — "All31old namedtests preserved plus five consolidated groups for36total, exact paint/phase observation and separate new native edges."
- **[[c18]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/comprehensive-review/review.txt` — "Four reproduced defects and diagnostic measurement/package gaps; no unconditional RAF fix or assumed root cause."
- **[[c19]]** `analyze-bundle` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/comprehensive-review/graph.json` — "Completed graph probes with disclosed coverage limits, supplemented by scoped code/reproduction evidence and23unchanged source hashes."
- **[[c20]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#8-migration` — "Bounded diagnosis, explicit unresolved-risk gate, complete frozen-source original both-host qualification, actual task10pass before real-VSIX/task11/final humanBUILD."
