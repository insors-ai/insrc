<!-- insrc:artifact PLAN-2846f076fd5f785f-s3 -->

# Plan: STORY-2846f076fd5f785f-s3

## Summary

**Epic:** `linked-scratchpads-vs-code`
**LLD run:** `wf-1796041800967-bsoqnr`
**LLD effective hash:** `8f720536b1f9...`

Preserve S003's completed Find work and all original task/test identities, and repair renderer validation scheduling under the still-open task10. The build adds a renderer-only lifetime owner with protected accepted proofs, fail-closed recovery and six focused tests, then reruns the unchanged full-size native timing and action workloads on both required VS Code versions. The 300 ms typing gap and 1.5 s acknowledgement limit remain mandatory; task11 audits final packaging and evidence before separate human BUILD approval.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`

S001 completed24tasks/42namedtests owns canonical TextDocument sc1, Milkdown/Crepe, source fidelity, exact-version proof handoffs, independent renderer/host validation, durable native recovery and click-only Send; keep1MiB/2MiB/300ms/150ms render/1500ms acknowledgement bounds. Native host verifier/document-owned executor unchanged. S002 completed16tasks/36namedtests owns saved-only list/index, cap10/cap20/3linepreview, guarded deletion and cross-story menu nonblocking-delivery/overbound-New fixes; no list/index mutation. These historical passing records are not fresh qualification. S003tasks1-9passed, task10failed current resumed1681.2ms while Find gates and floor timing passed; task11pending. Preserve all IDs/failed timing records and requalify both required hosts on current final runtime. Existing Find behavior/source isolation must remain. Planning re-read S001/S002/S003 BUILD lifecycle heads and summaries: S001/S002 remain completed with24/16 passingtasks; S003 t1-t9passed/t10failed/t11notstarted. LLDrevision2 is nowapproved and is the operative contract; preserve all23original named tests, add focused scheduling tests underexistingtask10 and requirefreshfinalruntime evidence without relabelling historicalpasses.

**Sources:**
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/BUILD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/TESTS.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/BUILD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/TESTS.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/CROSS-STORY-FIX-QUALIFICATION.json
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-PERFORMANCE.json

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
| 10 | **`t10`** Qualify full-bound find and concurrent typing latency | L | approved r1 | `t9` | live: Full-bound cold warm and dense query-to-paint cohort meets approved500ms p95 with complete counts; live: Mounted150ms p95 and lazy2second match-reveal cohorts retain every slow cold and failed sample; live: Active Find preserves original full1MiB typing acknowledgement render and action recovery budgets on both hosts; unit: Renderer retirement releases obsolete validation while preserving the latest300ms idle deadline and bounded ownership; unit: Accepted renderer proofs remain pinned through typing and reject stale forged and replayed ticket controls; unit: Replacement readiness epoch callbacks failures and disposal settle promises and clean every owned worker listener and Blob; integration: Failed renderer proof acceptance prevents authorization and retains the staged draft; integration: Real configured workers retire obsolete computation and independently verify the full current canonical base after replacement; integration: Renderer scheduling repair preserves source native actions recovery and saved-list boundaries under production regressions | [[c2]] [[c3]] [[c7]] [[c8]] [[c9]] [[c10]] [[c11]] |
| 11 | **`t11`** Verify final packaging compatibility and task accounting | M | approved r1 | `t8`, `t9`, `t10` | integration: Production backend extension VSIX and rollback preserve fixed local find assets source bytes and compatibility; smoke: Final11task acceptance audit maps current case source runtime corpus tool and native timing evidence | [[c1]] [[c3]] [[c5]] [[c6]] [[c7]] [[c8]] [[c9]] [[c10]] [[c11]] |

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

Under approved LLD revision2/HLD6, repair obsolete unaccepted renderer validation scheduling, then rerun unchanged full1MiB Find/typing/action clocks on both native hosts. Keep existing task10 identity and failed evidence. Implement private browser facade in proposed vscode-plugin/src/panels/scratch-browser-validation.ts, retain existing createScratchBrowserValidator name and fixed ScratchValidationClient/proof engine/host behavior, adapt renderer types in vscode-plugin/src/panels/scratch-validation-client.ts, vscode-plugin/src/panels/scratch-markdown-milkdown.ts and vscode-plugin/src/panels/scratch-editor-webview.ts. Add only approved scheduling/proof regressions and qualification evidence.

**Acceptance checks:**
- Full1MiB prose/code/caption/Unicode/long-line/dense1-character/zero-match and4096-byte-query corpora retain complete counts. Cold/warm query-to-painted count/current-highlight p95<=500ms includes75ms debounce/projection/worker/2RAFs; mounted navigation p95<=150ms and lazy reveal<=2s reported separately.
- With active Find and repeated query/navigation preserve <=150ms median trusted-keystroke-to-render and<=1500ms ordinary p95/latest sustained/burst/resumed canonical acknowledgement, unchanged300ms idle and explicit-action clocks; retain pending Save/Undo/Redo/lock/Send and interruption recovery.
- Both floor/current complete unchanged workloads with no smaller note bound, omitted cold/slow/missing samples, skip or substituted baseline. Record per-clock identity, source/runtime/tool/corpus hashes, index/window resource bounds and owned cleanup; retain every failure. If a target fails, stop for correction/requalification rather than revise acceptance silently.
- Renderer facade owns zero or one current fixed child worker/Blob generation, one active run plus newest queued request and exact candidate ticket owner. On new typing retire only active obsolete UNACCEPTED work: fence ownership before cleanup/rejection; unlisten/terminate/revoke and settle promises once. Replacement lazy at next eligible run after unchanged300ms typing gap or existing explicit expedite; no workers/full validation perkeystroke, continuous maxwait, parallel replacement pool or scheduler overlap. Keep confirmed warm base when no obsolete job exists.
- Accepted ticket pins its exact child until unchanged exact canonical confirmation or existing explicit revoke/invalidate/disposal. Typing never kills accepted proof, overwrites pin or forwards another validation to pinned child. Pane requires acceptCandidate(ticket)===true before state.authorize; false delivery/ownership prevents authorization/apply and retains stagedtext. On pin release queued request must still match actual confirmed source/baseKey; never relabel stale source or manufacture intent.
- Fresh child uses new epoch/empty verifier and full real current canonical base plus immutable latestdraft/expectedintent/identity through existing separately bounded messages. Preserve all codec/fidelity/source/version/ticket verification and independent fixed native host executor. Initialization-only ready is not reused for replacement readiness; each run awaits its owned child. Old ready/result/error/finally/control cannot alter replacement state or publish proof. Startup/control/timeout/cleanup failure terminalfailclosed, no automatic retry or synchronousvalidationfallback; retain draft and copyable recovery.
- Meaningful tests cover retirement releasing obsolete promise/deadline, continuous typing and digest/current guards, initial/replacementready, workerURL/listenercleanup and partialexceptions, oldgeneration callbacks/repeatedrequestIds/forgedexacttickets, pin/typing/confirm/revoke/stalequeuedbase, rejectedaccept preventsauthorize, fullcodec coldcanonicalbase and actual browser Worker termination. Fake ports prove lifecycle only; real workers/native tests prove behavior. Existing Save/Undo/Redo/autosave/lock/Send/deletion/conflict/reload/interruption and S002savedlist/menu/store regressions rerun without authority changes.
- Preserve original T10-PERFORMANCE.json and all25attempts/finalcurrent1681.2ms failure as immutable prior evidence before recording replacement qualification. Final both-host current-runtime40trustedforegroundtypingsamples each and all cold/warm/query/navigation/code/caption/lazy/Unicode/dense1044238hits/4096bytequery cohorts rerun serially on private displays. Retain every new failure/slow/missing/skipped/timeout attempt, rawsamples and exact source/runtime/bundle/corpus/tool hashes with ownedcleanup. No timer overrides, smaller corpus, percentile exclusion, best-of retry selection or performancewaiver. Task10 remainsfailed until mandatorygatespass.
- Execution order within this existing L task: implement and pass facade/proof/lifecycle/realworker/fullcodec tests first; then run affected offline/typechecks, then native lifecycle and fullboundsperformance serially on bothversions. No partial task10 pass. Retain task10's existing stable normal prose spans/currentDOMRangeoverlay and redundant-PMmetadata suppression: source docChanged immediately invalidates navigation identity and disables controls, retains lastpainted count/window only as visibly searching, schedules without automaticreveal; sourcepointer/focus cancels pendingcode reveal. Explicit query/Next alone requests deliberate reveal. Historical tasks4/5text remains unchanged; this LLD2aligned task10check is the operative refinement.

### 2.11 TASK-2846f076fd5f785f-s3-t11 — Verify final packaging compatibility and task accounting

Produce final backend/extension/VSIX and case-level acceptance audit, retaining source-preserving additive upgrade/rollback and current qualified assets.

**Acceptance checks:**
- All11tasks have acceptance evidence and complete mapped named-test results; ac1-ac3 map to actual current source/runtime/tool/corpus and required native/timing outcomes, with no skipped mandatory cases. Historical S001/S002 evidence is not relabelled S003.
- Production VSIX contains local fixed find worker and required assets, pinned compatible CM runtime and no fixture instrumentation; both TS configs/builds, CSP and offline/additive/older-daemon compatibility pass. Plain note/recovery bytes and shared IPC unchanged; revert extension assets with no data migration.
- Generated UX/sequence still render and match final implementation; maintain structured definitions through the workflow if behavior/relationships change. BUILD summary starts 'Epic impact:' and names S001/S002; record actual platform/evidence limits and do not call disabled reviews.
- Commit implementation and qualification evidence before final handoff; commit final tool-generated validation/approval records after the gate writes them. Do not require a newly generated gate timestamp to be committed before the same gate can finish. Human BUILD approval and completion remain separate.
- Final audit uses approved LLD2 and PLAN2, checks current generated UX/sequence/component companions against implementation, and includes facade/worker/positiveproofacceptance assets in runtimehash/package review. Retain tasks1-9 and original named-test histories without resetting build outcomes; record all newly added task10test outcomes. Plan/design approval does not qualify timing or approveBUILD.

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
| Renderer retirement settles obsolete run without waiting for its CPU result and keeps lasttyping+300ms deadline; continuous typing starts no full proof or replacement worker. | `t10` |
| Accepted ticket survives newer typing, cannot be replaced/forged/replayed, and exact canonical confirmation or explicit authorized revocation releases only its owner. | `t10` |
| Fresh replacement verifies the real canonical base and latest draft independently; no unverified cache reuse, stale epoch/control publication or source mutation. | `t10` |
| Constructor/readiness/error/messageerror/timeout/partial-cleanup/disposal races fail closed with draft retained and bounded worker/URL/listener ownership. | `t10` |
| Failed accept control delivery cannot call state.authorize or apply source; retained-draft failure is visible. Accepted pin release validates queued actual canonical source/base before replay; stale old-base job cannot be rebound. | `t10` |
| Use actual browser Worker with deterministic test-only long synchronous task to prove terminate prevents obsolete completion/publication; marker protocol absent from production bundle. Do not treat void terminate as a join. | `t10` |
| Production worker actual cold rebuild full1MiB canonical base/currentdraft with all supported/adversarial syntax rejects unsafe changes, and accepted handoff confirmation permits next valid edit without stale proof. | `t10` |
| Run original Find/native/source/action/recovery and saved-list suites against final runtime; no source/history/selection/Send mutation from search. | `t10` |
| Both-version current-runtime full1MiB active-Find cohorts meet unchanged150ms median render and1500ms ordinaryp95/latest sustained/burst/resumed acknowledgements; all40samples/host, cold/slow/failed attempts retained. | `t10` |
| Retain queryp95<=500ms, mountednavp95<=150ms andlazy<=2s for cold/warm/prose/code/caption/dense1044238matches/Unicode/4096bytequery/zero/coldreplacement while typing with real foreground focus. | `t10` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#3-contract-details` — "Existing ScratchEditorPane API and pane-private live Find, no new shared contract or host bridge."
- **[[c2]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#4-data-model-changes` — "Live immutable PM projection/offset mappings, complete literal Unicode match index, approved scope and all query/projection/index/window limits."
- **[[c3]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#6-error-paths` — "Generation/lifetime/worker/reveal failures, exact no-write/no-validation/Send/native ownership invariants, caption fallback and keyboard/IME edges."
- **[[c4]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#4-data-model-changes` — "Independent worker/session scheduling, stale scan/window/navigation suppression, PM/CM view-only and existing folded/lazy reveal constraints."
- **[[c5]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#8-migration` — "Pinned direct CM dependencies, fixed local worker/CSP packaging, reversible extension-only rollout without source or recovery migration."
- **[[c6]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#10-ux` — "Same-pane Find entry/bar, count/navigation/close/retry states, live rendered-text scope and accessible wrapping controls; generated UX source remains authoritative."
- **[[c7]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#7-test-strategy` — "Approved revision2 test strategy retains original Find/native/full1MiB subjects and adds renderer retirement/proof/readiness/failure/cold-base coverage; all20unique subjects mapped."
- **[[c8]]** `analyze-bundle` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/DESIGN-SELF-CHECK.json` — "Completed design analyzer plus direct pinned public PM/CM/caption/fold/API verification, current source recheck and disclosed graph/runtime qualification limits."
- **[[c9]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#3-contract-details` — "Approved LLDrevision2 createScratchBrowserValidator facade, lazy unaccepted retirement, exact accepted ticket pin, positive accept beforeauthorize and independent host/client proof invariants."
- **[[c10]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#6-error-paths` — "Renderer readiness/epoch/cleanup/queue/confirm/control failure paths and fullproof failclosed recovery. Tests/migration preserve1500ms,300ms,1MiB,2MiB and currentfailedhistory."
- **[[c11]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/LLD.md#8-migration` — "Repair stays under existingopen task10, preserves tasks1-9/history/IDs and T10failed1681.2ms evidence, requires fresh both-host qualification and task11finalaudit beforeBUILDapproval."
