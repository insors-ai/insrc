<!-- insrc:artifact PLAN-2846f076fd5f785f-s4 -->

# Plan: STORY-2846f076fd5f785f-s4

## Summary

**Epic:** `linked-scratchpads-vs-code`
**LLD run:** `wf-1796211541601-mjn7hx`
**LLD effective hash:** `a04b6c94316f...`

Preserve S004 dated entries and the existing native Markdown/source authority while qualifying a bounded public selection-state focus adapter. Keep the original11tasks/22named groups and prior failures. The build first proves typed state, selection styling, external focus and lazy/reentry behavior, then refreshes affected safety/package evidence and both-host correctness before unchanged full-bound performance qualification.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`, `s3`

S001 completed24tasks and owns the single pane, codec, independent proof, native source/history, lock/Save/autosave/recovery and explicit click-only Send. HLD10 authorizes only a bounded public focus integration repair during still-open S004 Task10; no ownership transfer, source/codec/proof/schema or public IPC change is permitted by this focus amendment. S002 completed16tasks: retain saved-only raw-source indexing, title/menu/list caps, physical3linepreview, generation/fence/deletion behavior and bounded store creation. S003 completed by human override with t10/t11 failed: preserve live rendered-text Find/reveal/IME/viewport/keyboard behavior, original40typing/133Find workloads and1991.5ms ordinaryp95/1829.6ms resumed failures against1500ms; current performance remains withheld, never inferred fixed. Current S004 t1–9 historical passes and all failed native/diagnostic attempts remain. Both-host current-product authoring/native/lifecycle passes do not clear the directly traced readonly focus failure; changed product runtime requires affected current qualification. Task10 remains incomplete and Task11 unadmitted. Current approved HLD10 explicitly permits the exported typed CodeMirrorBlock.selected seam in place of the focus-taking original selectNode, retaining renderer/controls/native authority. Task10 latest registered validation failed public selectNode external-focus/model-selection safety despite the corrected style assertion and partial native Search pass. This amendment does not convert historical native passes to current integration evidence; production integration remains absent.

**Sources:**
- .insrc/artifacts/BUILD-2846f076fd5f785f-s1.json
- .insrc/artifacts/BUILD-2846f076fd5f785f-s2.json
- .insrc/artifacts/BUILD-2846f076fd5f785f-s3.json
- .insrc/artifacts/BUILD-2846f076fd5f785f-s4.json
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/complete-diagnostic-audit/SUMMARY.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/focus-feasibility/select-node-failure-r1/registered-gate.json

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Qualify public editor integration before implementation | M | approved r1 | — | integration: PublicViewCompatibilityGate; live: PublicNativeSourceCompatibility | [[c1]] [[c5]] |
| 2 | **`t2`** Implement strict dated-entry grammar and creation-time semantics | M | approved r1 | `t1` | unit: DatedGrammarAndCalendar; unit: OriginalCreationDay | [[c1]] |
| 3 | **`t3`** Maintain current per-pane day and entry projection | M | approved r1 | `t2` | unit: DayEntryRanges; unit: ProjectionOwnershipAndBounds | [[c1]] [[c2]] |
| 4 | **`t4`** Protect timestamp boundaries and hidden ranges through native history | M | approved r1 | `t3` | integration: MarkerAndHiddenRangeEditing; integration: GuardedHistoryAndForgedMetadata | [[c1]] [[c2]] |
| 5 | **`t5`** Add bottom edit action and source-preserving first entry creation | M | draft r3 | `t4` | integration: BottomIconCreation; integration: CreationSourceFidelity; integration: LegacyCreationUndoRedo | [[c1]] [[c2]] [[c5]] [[c6]] |
| 6 | **`t6`** Render accessible day counts and safe pane-local collapse | M | approved r1 | `t5` | integration: DayCollapseA11y | [[c1]] [[c2]] [[c5]] |
| 7 | **`t7`** Compose day expansion with existing live Find reveal | M | approved r1 | `t6` | integration: FindDayReveal; integration: CanceledDayRevealAndViewportWindows | [[c1]] [[c3]] |
| 8 | **`t8`** Run production feature and cross-story safety regressions | M | draft r3 | `t7` | integration: S001S002S003CrossStory; integration: SavedListDateContent | [[c1]] [[c2]] [[c3]] [[c4]] [[c7]] |
| 9 | **`t9`** Verify packaged runtime and portable rollback | M | draft r3 | `t8` | integration: PackagedDatedRuntime; integration: RollbackDatedMarkdown | [[c1]] [[c2]] [[c4]] [[c7]] |
| 10 | **`t10`** Qualify trusted native authoring and grouped Find on both hosts | M | draft r3 | `t9` | live: NativeDatedAuthoringLifecycle; live: NativeGroupedFindAndAccessibility | [[c1]] [[c3]] [[c4]] [[c5]] [[c7]] [[c8]] |
| 11 | **`t11`** Record full-bound timing and final acceptance evidence | M | draft r2 | `t10` | live: NativeFullBoundPerformance; integration: FinalEvidenceAccounting | [[c1]] [[c2]] [[c3]] [[c4]] [[c7]] [[c8]] |

### 2.1 TASK-2846f076fd5f785f-s4-t1 — Qualify public editor integration before implementation

Use one fixed minimal real configured-browser/native-verifier fixture to prove the public day-view/history/reveal seams before broad implementation. This is a feasibility stop gate, not feature-wide or performance qualification.

**Acceptance checks:**
- Actual configured renderer and independent native source verifier admit standard day/timestamp headings without schema/verifier/serializer changes or private library access.
- Fixture demonstrates view-only hiding across paragraphs, lists, tables, images/captions and lazy/folded code without independent DOM reordering or source/selection/history mutation.
- Whole-entry deletion/history inverse, active caret/IME safety and day-before-Find reveal are feasible under the existing proof/native flow; distinguish prototype evidence from full runtime qualification.
- Publish exact source/runtime/host/fixture identities and failure evidence; no later task begins until this compatibility gate passes.
- Use a fixed representative small document and single supported native host for feasibility only; full feature/cross-story/dense/both-host evidence belongs to t8/t10/t11. Do not inflate prototype success into final acceptance.

### 2.2 TASK-2846f076fd5f785f-s4-t2 — Implement strict dated-entry grammar and creation-time semantics

Add proposed pane-private pure date parsing/formatting/range primitives over ordinary heading nodes, with no persistent IDs, metadata or schema extensions.

**Acceptance checks:**
- Exact top-level unmarked H2 date/H3 full timestamp/Undated grammar matches LLD, with complete-pair dated opt-in, safe legacy classification and literal code/quoted/nested examples.
- Reject normalized/overflow calendar dates, invalid offsets/leap seconds, mismatched day, duplicates/orphans/out-of-order structure without guessing or rewriting source.
- Capture local date/time/milliseconds/offset once for a new action; existing edits never restamp, time-zone/DST and backward-clock behavior preserve original day and deterministic source-stable timestamp ties.
- Source heading text is visible/searchable exactly; no hidden metadata prefix, ambient-zone regrouping or new daemon/IPC/storage contract.
- Explicit complete-pair opt-in rule governs legacy classification: date-looking headers with no full pair remain ordinary Undated content; diagnostics of whole dated structure begin only after a full pair is recognized.

### 2.3 TASK-2846f076fd5f785f-s4-t3 — Maintain current per-pane day and entry projection

Derive immutable document ownership/ranges/counts and current-generation readiness from the configured PM document; retain no persisted collapse/entry metadata.

**Acceptance checks:**
- One pane owns one current projection with complete valid ordered days/entry ranges and optional title/final Undated; legacy body counts1 when nonempty,0 when empty; empty dated entry counts1.
- Only current complete Doc/generation publishes counts and eligibility; a source change removes stale hiding immediately, cancels obsolete work and disables dated actions until readiness.
- Map affected ranges and yield rebuild work in<=4ms slices without full Markdown reparse per keystroke, arbitrary entry caps, truncation or selection-triggered validation.
- Source replacement, invalid structure, disposal and separate panes retain visible source-order content and correct independent lifetimes; no new list/index semantics.

### 2.4 TASK-2846f076fd5f785f-s4-t4 — Protect timestamp boundaries and hidden ranges through native history

Integrate a narrow private transaction guard preserving markers and hidden bodies while retaining ordinary body editing, complete-block deletion and valid native Undo/Redo.

**Acceptance checks:**
- Appending/typing/Enter in existing body never inserts or edits creation markers; local partial marker mutation, boundary merge and hidden-range edits refuse atomically before staging.
- Whole-entry/whole-document deletion is safe; deleting final entry removes its now-empty day in same isolated transaction, with exact Undo/Redo restoration including original timestamps.
- Trusted native canonical snapshots/history inverse remain source-authoritative, with no general arbitrary-command exemption or weakened independent source verification.
- Selection/IME/cross-pane/canonical conflicts retain current original source and complete recovery draft; marker visibility and Find offsets stay exact.
- Private source-action/history identity must be bound to current Doc and exact operation/inverse; forged transaction metadata cannot bypass structural/source guards. External canonical snapshots continue through the existing native-authoritative path.

### 2.5 TASK-2846f076fd5f785f-s4-t5 — Add bottom edit action and source-preserving first entry creation

Wire the single bottom pencil button through existing unlock/flush/native action barriers; insert at top of proper day and preserve legacy body in one undoable operation. Include the narrowly approved S001-owned shared codec/source-admission compatibility repair; no ownership transfer or generic HTML support.

**Acceptance checks:**
- One bottom button labelled New dated entry supports pointer/Enter/Space; locked invocation uses existing unlock, then flush/recheck; normal typing/day rollover/selection never creates blocks.
- Revalidate pane/session/current Doc/version/digest/admission/conflict/deletion/disposal/IME after awaits and before one timestamp capture/dispatch; duplicate clicks and stale replies never duplicate entries.
- Keep H1 first; add/reuse correct original-day section and insert before older entries; first explicit conversion adds Undated before unchanged legacy body only when nonempty.
- One isolated history event, no automatic Save/Send; focus empty body, expand target day and keep edit mode; rejected source preserves complete draft with existing recovery.
- Final marker overhead fits original1MiB/2MiB bounds or whole action refuses without source clipping/partial filesystem publication.
- Wrap public paragraphSchema via the shared configureScratchSchema for renderer and configured worker. Empty root paragraphs qualify only after an immediate meaningful root sibling or canonical-marker chain. Delegate truly empty/leading/nested list/quote/table behavior unchanged; no new schema node or vendor-private patch.
- Emit/admit only exact standalone column1 <br /> on a full physical LF/CRLF line in approved root context. Preserve raw fingerprints/spans and both independent checks. Refuse every other HTML form, attributes/comments/scripts, spacing/case aliases, indentation and inline/nested forms; never weaken exact intended-document equivalence.
- Anchor insertion to raw-source root AST heading offsets verified by occurrence order/depth/plain value against the current PM projection; no string-search offsets. Preserve all original prefix/suffix bytes, BOM at start, wrappers, spaces, Unicode and EOL. Add only required date/entry/Undated headings, canonical empty body and separators; ambiguous/stale anchors abort.
- Bind exact raw candidate to the internally constructed creation transaction's private beforeDoc/afterDoc/steps identity, consumed once; no arbitrary allow method, forged metadata, inherited/appended exemption or replay. Normal source staging and configured/native proof gates remain mandatory.
- Freeze body editing while creation awaits exact canonical confirmation/refusal, expedite using existing flush, then restore edit mode and focus empty body. Immediate typing must remain separate from creation's native Undo event. Refusal retains complete recovery draft; no duplicate insertion, automatic Save/Send or silent retry.
- Retain header-only/intended-empty-body refusal as a negative test; prove positive exact empty-body roundtrip and typing replacement. Cover empty/title-only/legacy/existing-day notes, consecutive markers, nested/hostile forms, CRLF/BOM/astral/combining text and final1MiB/2MiB expansion overflow.
- Task5 execution-sequence exception, effective only upon explicit human approval of PLAN revision3: retain registered gate1 as failed and preserve actual timestamps showing broad creation UI tests preceded new native creation/history qualification. Later native run96c6fe39 passed; do not rewrite that history or count the old verdict as a pass. For resubmission require all existing safety/source/intent/worker/native-history and independent1MiB/2MiB expansion tests to pass on current evidence, refresh affected bindings, and obtain a fresh registered validation verdict. No safety threshold, evidence requirement, future-task order or S003 failure is waived.

### 2.6 TASK-2846f076fd5f785f-s4-t6 — Render accessible day counts and safe pane-local collapse

Add public view/decorations-based contiguous day controls in the same pane without replacing canonical heading text or source editing order.

**Acceptance checks:**
- Newest-first dates and canonical timestamps remain visible/searchable; accurate entry counts and final Undated reflect current projection; bottom create icon remains after all sections.
- Day buttons have correct names/aria-expanded and Enter/Space behavior; default expanded and surviving toggles are pane-local, cleared on replacement/invalid/dispose.
- Collapse never changes PM source/selection/history/proof/save; refuse hiding active editable caret/NodeSelection/noncollapsed selection/IME and make hidden bodies inaccessible for pointer/keyboard/Send.
- Pending invalid or stale projection removes hiding and shows actionable current status without second user-selectable view or silent source normalization.

### 2.7 TASK-2846f076fd5f785f-s4-t7 — Compose day expansion with existing live Find reveal

Add only the private current-day pre-reveal adapter and viewport invalidation needed to reuse the existing Find session/view/code behavior.

**Acceptance checks:**
- Find complete live/unsaved counts include hidden day prose, canonical timestamp headings, marked text, captions and unmounted/folded code, independent of lock state.
- Only latest exact Doc/session/query/navigation request with live reveal authority expands target day before existing prose/caption/CM coordinate/unfold path.
- Recheck identity/authority after every await and bounded layout; one total2s reveal deadline, stale/revoked/passive results never expand/scroll/focus.
- Collapse invalidates visible windows without rescanning unchanged text or count clipping; preserve precise deep-CM/fold-gap windows, anchors, IME/modifier ownership and no source/selection/history/implicit Send.

### 2.8 TASK-2846f076fd5f785f-s4-t8 — Run production feature and cross-story safety regressions

Exercise the complete emitted editor through hostile calendars/source, history/recovery/IME/actions, invalid structures, size boundaries and unchanged saved-note list/Find behavior. Refresh only the evidence affected by the HLD10/LLD4 focus integration; retain previous outcomes and all failures.

**Acceptance checks:**
- Run LLD mapped pure/browser/integration tests with independent date/source/range oracles and actual production configured workers; verify no rewrite on open and exact legacy round trip.
- Retain S001 native ownership/proof/lock/Save/Undo/autosave/recovery/conflict/selection-Send behaviors and S002 saved-only H1/title/3linepreview/relevance/caps/delete semantics.
- Retain all original S003 projection/anchor/worker/caption/code/viewport/IME/modifier/revoked-reveal regressions; exact canonical text and protected source bytes remain unchanged where unedited.
- All failures preserved with exact current inputs; no fake-clock browser result reported as real native timing, no disabled/skipped mandatory test counted as pass.
- Requalify changed shared codec/admission and source capture against S001/S002/S003 safety: saved raw-source query may match <br /> and preview retains first3physical lines; live Find sees empty paragraph with no literal tag. Preserve earlier failures and t1–4 pass records, distinguish historical from current-runtime evidence.
- After the open Task10 public-focus candidate passes its fixed feasibility gate and is integrated, rerun affected current configured-browser/callback-contract/source/history/IME/pane/native-command/Find/saved-list cross-story safety checks before a new Task9 package certificate and final Task10 cohorts. Extend existing named groups; retain all historical t1–9 passes and failures without resetting them. Public-state adaptation changes only approved selectNode semantics: cover real typed selected-state eligibility/negative paths and original rendered controls, lazy selected placeholder, current model/visible selection, focus-neutral background text/node updates and normal explicit returns. Preserve all original named groups.

### 2.9 TASK-2846f076fd5f785f-s4-t9 — Verify packaged runtime and portable rollback

Audit actual VSIX assets/CSP/native worker inclusion and validate that old/new clients preserve ordinary dated Markdown without source migration.

**Acceptance checks:**
- Inspect actual VSIX bytes and emitted runtime for required fixed local assets/worker references, no test instrumentation/new cloud access or vendor-private patches; normal activation supports unchanged protocol.
- Portable SHA/provenance source fixtures demonstrate old-version read without open-time rewrite and new-version return without data loss; no dependency on worktree-only Git commits.
- Document rollback leaves date headings as standard Markdown; no automated timestamp removal or data rewrite and refused syntax keeps complete source/draft.
- Freeze final product/runtime/corpus/tool hashes before native/performance cohorts; any later source change invalidates affected downstream evidence and triggers only necessary requalification.
- Bind actual current packaged renderer/configured-worker and raw independent host-worker bytes; qualify old rich-client refusal/fallback preserving all bytes. No marker stripping or automatic migration.
- A product focus change invalidates affected old runtime/package/native evidence. Following affected Task8 safety refresh, audit a new actual VSIX, portable rollback/fallback/return and exact raw host-worker/runtime/source provenance, then freeze new product/tool/corpus bytes before FINAL Task10 integrated correctness cohorts. Fixed compatibility prototypes have their own pre-cohort candidate/tool freeze and are not package or product acceptance. Revisit Task9 while Task10 remains open; preserve the acyclic original dependency graph and all historical records. Qualify the actual bundled public export/state contract and retain original configured renderer/libraries without shipped fixture hooks; package inspection alone cannot establish selection/lazy behavior.

### 2.10 TASK-2846f076fd5f785f-s4-t10 — Qualify trusted native authoring and grouped Find on both hosts

Extend this still-open Task with the approved HLD10/LLD4 typed public selection-state focus repair: fixed actual-configured/native feasibility first, bounded integration only after success, affected Task8/9 refresh and final source-matched both-host correctness. Preserve original setSelection/selectNode failures and partial causal pass; no broad fallback follows an insufficient public seam.

**Acceptance checks:**
- Trusted bottom click, existing-entry edits/date retention, locked unlock/create, correct top focus and repeated click handling pass on actual required floor/current host versions.
- Real Undo/Redo/Save/autosave/reload/multi-pane/conflict/recovery/IME and cross-story source/Send/list behavior pass; native source authority and all draft preservation remain.
- Real keyboard toggles/Tab/aria and collapsed prose/caption/lazy-folded-code Find reveal pass; no hidden deletion, stale expansion or source/caret/history mutation.
- Record actual host versions/hardware/exact frozen source/runtime/fixture hashes and owned cleanup; diagnostics use context-fenced non-focus-changing reads and no unrelated user's processes.
- Use current runtime/source hashes for empty-note/title-only/legacy/existing-day creation, immediate typing isolation and exact native source Undo/Redo; preflight parsing and historical t4 native passes are not current task5/10 acceptance.
- Before production wiring, freeze one fixed small actual-configured public-state candidate and genuine owned current-native causal comparison. Verify original runtime instance against exported typed CodeMirrorBlock and selected Ref; no unchecked casts/private field access. Adapt selectNode only through that authoritative public selected value, never original focus-taking selectNode, even within an intentional focus scope. Prove selected/deselected styling while actual NodeSelection is current, exact model kind/range/direction and external focus preserved during background text/node synchronization, delegated receiver/return/optional callback availability, dom/contentDOM/multiType/update identity, startup reconstruction, selected unmounted placeholder followed by actual CM mount, offscreen teardown/rebuild, config/theme/preview behavior and destroy/listener/scope cleanup. Include current selection on pointer/Tab/Escape/native-command return after canonical updates/Undo/lock changes, rapid and settled native Search from locked/editable code/prose/query and sibling/peer/native-window ownership. Original selectNode also initialized lazy CM: public selected assignment alone is not lifecycle proof. Mock-only/static API/partial Search success is insufficient. Preserve every attempt and stop for human/design decision if public state, another delegated callback, current-selection/reentry or lifecycle fails.
- Only after complete fixed feasibility passes integrate the typed per-view public factory/selection-state adapter before positive initialization readiness. Sole delegation exception is selectNode display via verified original selected.value, with original focus-neutral deselectNode and all other optional callbacks/receivers/return values preserved. Do not force CSS classes or maintain a second selected store. Original focus-taking setSelection runs only for exact live pane/view/native-document/root focus ownership or an independently validated synchronous exact-view focus-only scope. Check identity/version/sequence/conflict/deletion/failure/readiness BEFORE transfer and clear scope in finally. Use current model/user-selected caret on explicit return; no cached replay, forced model selection, clearing, fake input, source/proof/public IPC change, vendor-private fields/prototype patches, renderer/library replacement or after-theft refocus. Missing/foreign public instance/state withholds readiness; no automatic fallback implementation.
- Following integration, refresh affected Task8 safety, Task9 actual package/portable rollback/new pre-cohort freeze, then rerun BOTH required hosts against exact final runtime: full authoring/actions/15-role lifecycle, source/history/proof/lock/Save/autosave/recovery/IME/Send, dated creation/guards/grouped/caption/lazy/folded Find and native Search focus. Include rapid and settled real shortcuts from prose/code/query, other-field/peer-pane/native-window focus, canonical edits while away and exact current selection/styling on return. Old runtime passes and prototype passes are historical, never final-current qualification.
- Task10 remains incomplete until all existing and added checks pass registered validation, without accounting/performance override. This explicit forward revisit of t8/t9 after bounded t10 integration preserves original IDs/dependencies and historical Task5 ordering exception; it is not a retroactive order claim. Task11 remains unadmitted until current Task10 passes.
- Fixed feasibility requires a causal negative control: on the pinned current host and same real configured candidate fixture, retain the unadapted Search-focus-then-code-focus-theft result with passive context-fenced diagnostics. Then rerun the same fixed source/configuration/input sequence with ONLY the proposed public adapter added. Baseline non-reproduction, stack-wrapper-only or timing/workload variation is inconclusive/failed feasibility and stops integration; never select a passing retry. Preserve all failures and configuration differences. This correctness proof does not alter original performance input, clocks or foreground focus. Retain styling-diagnostics-r1 and select-node-failure-r1 including false registered verdicts. Configured public-API background node-selection baseline must reproduce external focus and model-selection failure with the previous unadapted callback, then prove both remain correct with the public-state candidate. This browser baseline does not substitute for genuine native Search negative control or full native reentry coverage.
- The HLD10/LLD4 extension of PublicViewCompatibilityGate is NEW focus feasibility work executed under open Task10 and its existing NativeDatedAuthoringLifecycle/NativeGroupedFindAndAccessibility groups. Coverage may reference historical Task1 for unchanged day-view behavior plus Task10 for the amended public-state obligations. Never relabel Task1's earlier pass as public-state qualification, reopen/erase completed outcomes, add duplicate named groups or bypass current Task10 validation.

### 2.11 TASK-2846f076fd5f785f-s4-t11 — Record full-bound timing and final acceptance evidence

Run unchanged original native typing/Find workloads plus dated stress corpus on frozen runtime, retain inherited and new failures honestly and prepare final BUILD/TESTS for human approval.

**Acceptance checks:**
- Measure all original40typing samples/133Find rows plus dense full1MiB dated corpus on required hosts with unchanged real-input/paint/ack clocks,300ms idle and2MiB messages; capture all cold/warm/slow/failed attempts.
- Required limits remain<=150ms median render,<=1500ms ordinaryp95/latest burst/sustained/resumed acknowledgement, Findp95<=500ms, mountednavigationp95<=150ms,total lazy reveal<=2s,projection slices<=4ms.
- S003 floor1991.5ms/resumed1829.6ms and withheld corrected current qualification remain disclosed inherited evidence, never presumed fixed by override. An unchanged miss is a failed gate, not license for budget/sample/clock/focus changes, unchanged retries or unrelated scheduling work.
- If mandatory floor gate fails, preserve result and mark withheld current cohort as unqualified per existing policy; do not claim both-host pass or complete later task automatically. Terminal result is reviewable evidence for explicit human decision.
- Reconcile all11task outcomes/named tests/source and package hashes, companions, no-scope-creep/rollback and cleanup; no direct automated review call, no automatic human BUILD approval.
- If MCP transport times out inspect persisted BUILD/TESTS once and report actual outcome; do not repeat approval/validation blindly or implement separately deferred outcome-retrieval ISSUE.
- Focus repair requalification uses the actual final Task9-frozen runtime after current Task10 acceptance. Preserve byte-identical original40typing/133Find workloads, clocks, foreground/input focus,300ms idle and size/latency limits; the focus correctness fixture's readiness observations cannot become a performance delay or focus-repair workaround. Include full1MiB minimum-length dense entry AND day corpora without caps, retain all cold/warm/slow/failed attempts and owned cleanup. Mandatory floor failure is terminal failed evidence with current performance withheld; no unchanged retries or automatic completion. The corrected style assertion and public-state prototype are correctness evidence only; neither admits Task11 or changes original timed inputs. Preserve the newly identified selectNode failure as distinct history.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| DatedGrammarAndCalendar: exact heading depths/unmarked text, complete-pair opt-in, Gregorian/leap/time/offset validation and strict ranges | `t2` |
| OriginalCreationDay: editing/append/zone/DST/mtime do not restamp; real-clock backward and equal timestamps preserve original-day/instant ordering | `t2` |
| DayEntryRanges: unique ordered days, valid containment/Undated and0/1legacy count, body headings/code/quotes remain literal, duplicate/out-of-order/mismatch diagnostics | `t3` |
| ProjectionOwnershipAndBounds: immutable Doc/generation cancel, affected-range updates/yield<=4ms, dense full1MiB metadata with complete counts and no hidden cap | `t3` |
| PublicViewCompatibilityGate: all real node types/tables/lists/code/images/math, empty paragraphs and multi-pane teardown; no private nodeview access or DOM reordering HLD10 public-state amendment: compile against exported CodeMirrorBlock type, verify actual original class/selected Ref identity and runtime watcher behavior. Original selectNode must not run in the adapted path; selected true/false must drive existing styling AND selected lazy lifecycle, including an unmounted selected placeholder, actual mount/teardown/rebuild and destroy-once. Preserve all delegated optional callbacks/receivers/return values/dom/contentDOM/multiType. Test throws and scope cleanup, foreign/missing state and stale/disposed instance failure. Mock contract checks supplement, never replace actual configured browser/native qualification. | `t1`, `t10` |
| BottomIconCreation: locked/editable paths, unlock/flush barriers, duplicate clicks, correct top insertion/focus and conflict/IME/deletion/stale abort | `t5` |
| CreationSourceFidelity: existing canonical marker text stays unchanged after body edits, normal Markdown heading codec parity, protected spans/EOL/Unicode/whitespace exactness and1MiB marker-overhead overflow | `t5` |
| LegacyCreationUndoRedo: no source change on open/toggle, first explicit insertion preserves legacy body/H1, one isolated Undo returns exact original source and Redo retains same timestamp | `t5` |
| MarkerAndHiddenRangeEditing: partial marker/boundary/hidden edits atomically refused, whole entry/day cleanup and select-all delete safe, mapped history inversion/host snapshot distinguished | `t4` |
| DayCollapseA11y: Enter/Space aria-expanded accurate count, title/Undated ordering, refusal to hide caret/selection/IME, no source/selection/history/save/proof effect | `t6` |
| FindDayReveal: full unsaved counts in collapsed days including prose/formatting/captions/lazy folded CM, expansion before existing reveal with one deadline; stale/revoked generation never toggles; collapse updates viewport windows without rescan | `t7` |
| S001S002S003CrossStory: native lock/Save/Undo/autosave/recovery/conflicts/click-only Send, saved-only list title/preview/relevance/delete and all original Find regressions Extend with public callback-contract/ownership/explicit-focus-scope negatives and configured runtime focus regressions; retain native/history/source proof and saved-only list semantics. | `t8` |
| GuardedHistoryAndForgedMetadata: retain PLAN's task4 group for private canonical/history identities, forged/appended metadata and exact native inverses | `t4` |
| CanceledDayRevealAndViewportWindows: retain PLAN's task7 group for revocation/cancel/viewport safety | `t7` |
| CreationSourceFidelity amendment: real configured renderer/worker root empty paragraph roundtrip; empty source; leading/noneligible/nested/list/table shapes; consecutive marker chain; all HTML aliases/attributes/inline/nested/script/comment hostile forms refuse. Raw BOM/LF/CRLF/Unicode/escaping/legacy wrapper bytes remain exact; header-only draft with intended empty paragraph must still refuse; size expansion tested at/beyond final1MiB and2MiB | `t5` |
| BottomIconCreation amendment: one-shot candidate identity/replay/append forgery, ambiguous heading offsets, duplicate headings in code/Undated, post-await external edit and local flush version change; freeze typing until canonical confirmation, isolate history, then focus editable empty paragraph | `t5` |
| NativeDatedAuthoringLifecycle: trusted bottom icon click, body edit preserves date, locked mode, Undo/Redo/reload/conflict/recovery and native Save/autosave Include empty-note/title-only/legacy/existing-day creation, immediate typing isolation, exact source Undo/Redo, no implicit disk Save/Send, conflict/refusal recovery and raw worker/current runtime hashes. Focus amendment: fixed representative public-seam feasibility FIRST, then final integrated runtime on floor/current. Verify all NodeView optional methods and original receivers for delegated methods; selectNode is the HLD10 public-state exception, dom/contentDOM identity, update/multiType, selectNode/deselectNode styling, destroy once, startup reconstruction, lazy mount/unmount, root/document/pane lifetime and zero leaks. Verify exact native source and current model/visible selection after external change, Undo/Redo, lock, explicit native focus commands, pointer/Tab return, IME and source-admission/recovery. A focus-only synchronous scope must be unforgeable, exact-target/current-version, prechecked and cleared on throw; no await or source authority. Require actual background NodeSelection to preserve external field focus, exact current model type/range and existing selected style without original selectNode focus or stale text conversion. Verify selected lazy placeholder/late mount, config/theme/read-only behavior, callback availability, destruction and exact current selection on all deliberate returns; pinned typed/state support is a gate, not inferred from declaration alone. | `t10` |
| NativeGroupedFindAndAccessibility: real keyboard header toggles/Tab order, hidden content inaccessible, prose/caption/lazy-folded-code reveal, stale source interaction preserves caret and no implicit Send Focus amendment: reproduce baseline failure with passive context-fenced diagnostics; then trusted Ctrl+Shift+F from locked/editable prose/code/query must leave native Search focused across delayed readonly synchronization. Include rapid and settled transitions, repeated/multiple-pane/window routes, current source/version/digest unchanged, then explicit return without stale caret/range/selection direction/node styling. Query input/Undo/IME/Escape and caption/lazy/folded-code/day reveal retain exact behavior. Other callbacks stealing focus or natural reentry leaving stale selection FAIL feasibility; no callback suppression that drops styling or post-command refocus. Keep recorded select-node-failure-r1 as a mandatory negative baseline in the bounded configured fixture. Adapted background text/node selection both preserve external focus and current selection; fixed native body/input/control differ only by adapter enable. Full genuine pointer/Tab/Escape/native command and rapid/settled Search proof remains required; ordinary native path coverage is distinct from the direct public-API selection reproduction. | `t10` |
| NativeFullBoundPerformance: original40typing samples and original133Find rows plus S004 dense entry/day corpus on both floor/current; exact unchanged clocks/no focus-mutating diagnostic reads, failure retention and owned process cleanup A corrected focus fixture cannot change original40typing/133Find input, clocks, foreground focus,300ms gap or budgets; dense entry/day corpus remains full1MiB. Requalification runs only after current package/native correctness passes. | `t11` |
| PackagedDatedRuntime: inspect actual VSIX runtime bytes/CSP/activation and required workers; no test instrumentation/vendor internals/new IPC Bind raw current host-worker bytes and packaged renderer/configured-worker bytes to this codec repair. After focus product changes freeze NEW product/runtime/tool/corpus/package bytes; regenerate actual VSIX and affected rollback/cross-story/native evidence. Confirm no qualification adapter/probe or focus repair hook ships. | `t9` |
| SavedListDateContent: H1 title remains source, saved-only generation changes after actual save, exact3linepreview/search includes standard dated headings with unchanged caps/ranking Canonical <br /> remains raw saved text and can match a raw-source query; live Find does not gain literal tag text. | `t8` |
| RollbackDatedMarkdown: old editor reads portable dated source without open-time rewrite, return to new editor preserves content, refused old syntax keeps original source/draft, portable fixtures not Git-only commits Older rich client may refuse the new narrow subset and fall back to existing text editor; prove original bytes retained, never strip markers. | `t9` |
| FinalEvidenceAccounting: retain PLAN task11's named group; audit all22 groups,11tasks, actual current source/runtime/tool/corpus hashes, owned disposal, inherited/new failures and human gates without outcome resets. Retain Task10 gate1–3, all passive/stack-probe/rapid/settled failures and diagnostic passes distinctly. Preserve original11IDs/22groups and historical t1–9 outcomes; refresh affected evidence instead of reset/selected-pass. Original timed workloads remain byte-identical. Retain styling-diagnostics-r1 and select-node-failure-r1, including registered false verdicts; no failure removal, mock-only substitution or selected-state prototype relabeling as final Task10 passage. | `t11` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/LLD.md` — "S004 keeps dated entries, original timestamps, collapsible days and the canonical empty body within the existing native Markdown editor. This amendment separates code-node selection display from focus"
- **[[c2]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/LLD.md#1-epic-impact-analysis` — "S001 source/proof/Undo/Save/recovery remains authoritative; S002 saved-only list/title/preview/index behavior unchanged."
- **[[c3]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/LLD.md#4-data-model-changes` — "Day collapse and live Find: full counts, exact live reveal authority, day expansion before existing code/caption reveal,2s total bound and no source/selection/history change."
- **[[c4]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/LLD.md#7-test-strategy` — "Both-host full-bound native/typing/Find/package evidence retains S003 failed timing and withheld corrected current qualification; no budget/sample/clock changes or manufactured pass."
- **[[c5]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/LLD.md#10-ux` — "Bottom edit icon explicitly inserts at top; existing blocks retain original timestamp/day. Approved UX and sequence companions are source-generated from this LLD."
- **[[c6]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t5/registered-gate-1.json` — "Task5 gate1 failed required native-before-broad-UI ordering and missing2MiB overflow coverage. Actual execution history is retained; a proposed explicit human sequence exception does not waive safety "
- **[[c7]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/LLD.md#4-data-model-changes` — "HLD10 permits this bounded repair during open S004 Task10; S001 retains rendering/native source/proof/history ownership. No new persisted entity, source marker, schema, public IPC or user control. One"
- **[[c8]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/LLD.md#8-migration`
