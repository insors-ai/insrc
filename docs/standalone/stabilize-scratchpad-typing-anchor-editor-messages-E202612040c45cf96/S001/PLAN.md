<!-- insrc:artifact PLAN-0c45cf96345d12a3-s1 -->

# Plan: STORY-0c45cf96345d12a3-s1

## Summary

**Epic:** `stabilize-scratchpad-typing-anchor-editor-messages`
**LLD run:** `wf-1796405098285-tmm1pw`
**LLD effective hash:** `0c45cf96345d...`

Build a visible typing caret and fixed bottom messages while moving full Markdown compilation/validation behind a two-second pause. Establish bounded pending-edit recovery and exact action acknowledgement first, then preserve date/Find presentation and enable deferred capture only when those dependencies are ready. Finish with separate complete browser checks and real native VSCode full-bound timing/crash-recovery qualification; human BUILD approval remains a later gate.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: Standalone typing follow-up with no parent Epic siblings.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Show the theme caret and pin messages below the editor | M | — | — | integration: ScratchTypingCaret; integration: ScratchBottomMessageRail | [[c1]] [[c5]] [[c6]] |
| 2 | **`t2`** Represent bounded pending edits before Markdown exists | M | — | — | unit: ScratchPendingJournalIdentity; unit: ScratchPendingJournalBounds | [[c2]] [[c3]] [[c5]] |
| 3 | **`t3`** Persist recoverable pending edit journals | M | — | `t2` | unit: ScratchPendingJournalBounds; integration: ScratchJournalRecovery | [[c2]] [[c3]] [[c5]] [[c7]] |
| 4 | **`t4`** Compile and recover step-mirrored candidates off the input path | M | — | `t2`, `t3` | integration: ScratchDeferredCompile; integration: ScratchJournalRecovery | [[c1]] [[c2]] [[c3]] [[c5]] |
| 5 | **`t5`** Integrate native pending ownership and checkpoint admission | M | — | `t2`, `t3`, `t4` | integration: ScratchNativePendingOwnership; integration: ScratchPendingJournalIdentity | [[c2]] [[c3]] [[c5]] [[c7]] |
| 6 | **`t6`** Flush captured edits safely for actions and lifecycle transitions | M | — | `t2`, `t3`, `t4`, `t5` | integration: ScratchExplicitFlush; integration: ScratchJournalRecovery | [[c2]] [[c3]] [[c5]] [[c7]] |
| 7 | **`t7`** Map dated presentation across pending body edits | M | — | `t2` | integration: ScratchMappedTypingPresentation | [[c1]] [[c4]] [[c5]] |
| 8 | **`t8`** Use current mapped owners for Find copy and Send | M | — | `t7` | integration: ScratchMappedTypingPresentation | [[c1]] [[c4]] [[c5]] |
| 9 | **`t9`** Enable true two-second idle compilation and validation | M | — | `t2`, `t3`, `t4`, `t5`, `t6`, `t7`, `t8` | unit: ScratchTypingIdleDeadline; integration: ScratchDeferredCompile; integration: ScratchExplicitFlush | [[c1]] [[c2]] [[c3]] [[c4]] [[c5]] |
| 10 | **`t10`** Qualify browser contracts and scratchpad compatibility | M | — | `t1`, `t2`, `t3`, `t4`, `t5`, `t6`, `t7`, `t8`, `t9` | integration: ScratchTypingRegression; integration: ScratchTypingCaret; integration: ScratchBottomMessageRail; integration: ScratchMappedTypingPresentation; integration: ScratchJournalRecovery | [[c1]] [[c2]] [[c3]] [[c4]] [[c5]] [[c6]] [[c7]] |
| 11 | **`t11`** Qualify native typing recovery and prepare BUILD approval | L | — | `t10` | live: ScratchTypingNativeQualification | [[c1]] [[c2]] [[c3]] [[c4]] [[c5]] [[c6]] [[c7]] |

### 2.1 TASK-0c45cf96345d12a3-s1-t1 — Show the theme caret and pin messages below the editor

Apply the approved cursor-token styling and48px bottom message rail, with a scrollable editor/recovery region and correctly clipped Find/reveal geometry.

**Acceptance checks:**
- Focused unlocked prose and real CodeMirror show exactly one insertion indicator from editorCursor foreground with editor-foreground fallback; locked/blurred/IME modes and native date selection remain correct under light/dark/high-contrast tokens.
- Move existing primary/day messages into a nonshrinking48px keyboard-scrollable footer; no top message nodes remain. Empty/progress/error/long/simultaneous messages keep title/caret/content rects and scroll position stable. Preserve error ownership/live-region behavior; retained recovery fields are outside PM in the middle scroll region.
- Toolbar and footer stay pinned while the middle region scrolls; Find/reveal/CM viewport and bottom caret positions exclude occluded footer/header areas at280/320/900px and100/200 percent zoom. Save matching runtime screenshots beside the approved design.

### 2.2 TASK-0c45cf96345d12a3-s1-t2 — Represent bounded pending edits before Markdown exists

Add the private v2 edit-frame/checkpoint/receipt contracts and reserved renderer sequence state while preserving existing Markdown-v1 compatibility; keep production deferred capture disabled.

**Acceptance checks:**
- Versioned capability/epoch/base/fingerprint/pane identities, contiguous frame sequences, duplicate equality, changed-step allowlist and hard byte/depth/count bounds are parsed explicitly. Journal frames cannot authorize source application.
- Renderer state reserves draftSeq immediately and reports pending before a Markdown string exists. Old compile/proof/receipt/apply acknowledgements cannot clear a newer candidate or overwrite local pending Doc; exact source conflict behavior remains fail-closed.
- Existing v1 draft/full-string parser/state fixtures remain supported as negotiated legacy behavior; unknown capability versions do not silently enable the new path. No eager/deferred protocols mix within an epoch.

### 2.3 TASK-0c45cf96345d12a3-s1-t3 — Persist recoverable pending edit journals

Extend the private recovery store with an immutable base header and bounded separately persisted step frames plus durable receipts, retaining legacy Markdown records.

**Acceptance checks:**
- Persist only changed frame payloads per edit under existing regular/no-follow/private-directory/atomic-rename/fsync discipline; do not rewrite the complete base or growing frame array per key. A durable receipt covers only successfully persisted contiguous frames.
- Enforce approved1MiB base,2MiB frame,8MiB pending epoch,1024-step and64-depth bounds with idempotent duplicates, gap/mismatch/corrupt/IO failure retention. Accepted writes complete after detach; independent URI/window/pane/epoch origins cannot overwrite or cross-acknowledge.
- Keep original epoch base and frame history while newer edits exist; do not rebase/drop an older prefix during typing. Only verified current checkpoint coverage allows safe compaction/reset. Legacy v1 files remain readable/discardable unchanged and incompatible v2 records remain inert/retained.
- Versioned physical identification/namespacing keeps v2 base/frame records inert to a legacy recovery reader; current readers still discover original v1 Markdown records. Unknown-version records are retained, not interpreted as malformed v1 or deleted during rollback.

### 2.4 TASK-0c45cf96345d12a3-s1-t4 — Compile and recover step-mirrored candidates off the input path

Extend the configured codec worker boundary to mirror bounded accepted steps and compile/derive intent only on an explicit idle/flush request, including explicit v2 recovery replay.

**Acceptance checks:**
- Initialize an exact configured base/fingerprint and replay only the allowed schema/Step encodings with contiguous identity checks. Ordinary mirror messages perform no Markdown serialization/parse/roundtrip/full intent calculation; no full Doc JSON transfer occurs per key.
- Compile requests operate on one immutable exact epoch/sequence/base candidate, with one active job and one latest desired generation. Stale/unsupported/failed results cannot publish or grant authority; existing independent browser/native source proof remains required.
- An explicit recovery request reconstructs exactly the last durable contiguous journal prefix, compiles/validates it and returns a bounded recovery copy. Never auto-apply/rebase over changed source; keep unsupported/corrupt/oversized records and original source. Worker readiness/failure/disposal paths preserve pending data.
- Replay matches the actual configured live Doc's source intent across LF/CRLF, dated empty-paragraph markers, formatting/links/images, real code and table edits. Compile preserves original source EOL and passes independent configured-codec/native fidelity before application.

### 2.5 TASK-0c45cf96345d12a3-s1-t5 — Integrate native pending ownership and checkpoint admission

Wire journal capability negotiation, durable receipt routing and reserved sequence ownership into the native document controller and bridge before advertising the deferred path.

**Acceptance checks:**
- The native controller counts pre-compilation edits and pending persistence as pending; validate pane/URI/window/epoch/original base/sequence ancestry before accepting frames. Durability acknowledgement and source application acknowledgement stay distinct.
- A current compiled checkpoint uses its reserved identity and follows the existing exact full-draft validation/proof/adopt/native apply/ack chain. Source change and older native ack races preserve later frames and local Doc; no journal automatically edits the TextDocument.
- Negotiated legacy panes keep their existing protocol; new capability is advertised only when its backing protocol/store/worker/native ownership are ready. Detached/closed/error paths retain admitted persistence and never report clean merely because no Markdown exists.

### 2.6 TASK-0c45cf96345d12a3-s1-t6 — Flush captured edits safely for actions and lifecycle transitions

Extend existing acknowledgement barriers and recovery-facing actions to cover reserved but uncompiled candidates, including Save/Send/lock/history/assets/close/delete/source changes.

**Acceptance checks:**
- Explicit Save/Send/lock/Undo/Redo/source-changing asset insertion and orderly lifecycle capture expedite only their captured sequence before2000ms, then wait for compilation, independent proof and exact native acknowledgement. Preserve20s action timeout; newer typing refuses the old action instead of recapturing bytes.
- Native close/delete/source replacement/conflict checks and renderer retention treat uncompiled journal work as pending. Recovery text comes from an explicit verified checkpoint/replay, never a stale older state.markdown string. Accepted persistence completes on detach and exact durable receipts support explicit recovery.
- No automatic Send, false save, source/undo authority bypass or cross-pane action occurs. Test delayed IO/workers, late acknowledgements, failed flush, source races and reopening/legacy recovery compatibility.

### 2.7 TASK-0c45cf96345d12a3-s1-t7 — Map dated presentation across pending body edits

Add the lazy exact-Doc protected-owner mapping and mapped decorations needed to retain friendly metadata during pending typing; keep its activation optional until consumers are ready.

**Acceptance checks:**
- Safe body transactions retain friendly label text/collapse preference and stable widget identity using PM decoration mapping plus exact before/after Doc identity; no raw/friendly alternation, full header validation or eager full label-table cloning per key.
- Resolve protected metadata owners lazily from stable baseline identifiers and the current mapping prefix; detect deletion/unsafe structural changes and preserve original timestamps/precision plus existing source/metadata guards.
- Bound retained mappings with the approved pending budget; yielded idle rebuild compacts the source-bound table. Governed creation/replacement/invalid cases retain explicit repair/fallback rules. Default behavior stays compatible until t8/t9 supply the full consumer path.

### 2.8 TASK-0c45cf96345d12a3-s1-t8 — Use current mapped owners for Find copy and Send

Adapt existing Find and visible-selection consumers to the pending body-edit mapping, retaining exact displayed text, stale-result refusal and user focus.

**Acceptance checks:**
- Find invalidates old Doc/worker results immediately; full projections rebuild after typing idle or explicit read-only query/navigation interaction. Collapse/scroll uses windows only and never starts Markdown compilation or source application.
- Visible date selection/copy/explicit Send resolve exact current owners from stable mapped widget identity, including partial/mixed selections and body edits before the label. Reject stale/foreign/hidden/disconnected data; preserve metadata edit protections and native pointer/keyboard selection behavior.
- Pending typing cannot publish stale highlights/reveal, change timestamp identity, move focus/caret through background work or automatically Send. Existing code/caption/source fallback and duplicate-minute Find behavior remain compatible. New path remains gated until complete observer/native activation.

### 2.9 TASK-0c45cf96345d12a3-s1-t9 — Enable true two-second idle compilation and validation

Replace eager whole-document observer capture with bounded delta staging and one2000ms trailing compile/proof scheduler, enabling the new path only after recovery/actions/presentation are complete.

**Acceptance checks:**
- Ordinary synchronous transaction admission captures changed steps/Doc reference and reserves pending identity only. Instrument actual serializer/parse/full-intent/proof calls to prove zero starts during continuous typing and before1999ms; exactly one latest compile begins after2000ms from final accepted input/compositionend.
- No max-wait, duplicate debounce layer or host/selection/layout-triggered compilation. New input resets deadline and cancels stale publication; one active immutable job plus latest desired generation remains bounded. Full compilation/proof runs off the input/render task.
- Explicit captured actions retain immediate expedite and existing native acknowledgement safety. Initial load and governed source/creation operations are separate explicit paths. Unsafe/oversized/IO/worker failure retains source/journal/local text with footer feedback; no hidden eager fallback or periodic compile to evade caps.
- Preserve the approved fixed footer/caret behavior and stable dated/Find presentation with the production deferred path active. Update intentional old300ms assumptions without weakening fidelity, transport, recovery or action checks.

### 2.10 TASK-0c45cf96345d12a3-s1-t10 — Qualify browser contracts and scratchpad compatibility

Run the complete focused unit/integration/contract and trusted browser UX matrix with the deferred path active; fix critical findings and retain evidence before native qualification.

**Acceptance checks:**
- Owned Node22 unit/integration/contract and actual configured-editor/worker tests pass with no mapped case missing/skipped and confirmed actor closure. Cover exact2000ms trailing behavior and zero per-key full compilation; state/protocol/journal/bounds/actions/recovery/supersession/source-race/error paths all preserve ownership.
- Trusted browser tests cover prose/code caret,48px footer and long-error accessibility, stable rects/scroll/focus, clipped Find/reveal, mapped metadata/selection, light/dark/high-contrast tokens and280/320/900px x100/200 percent zoom.
- Existing source/EOL/codec/proof/history/rollback/toolbar/lock/assets/dated creation/guard/view/Find regressions pass; amend only intentional timer/footer expectations. Critical cross-boundary self-review findings are fixed with meaningful regressions.
- Save source hashes, exact test mappings, logs/cleanup and runtime screenshots beside LLD; clearly label browser evidence and leave native1MiB/host lifecycle claims to t11. No packaging/install or human BUILD approval is part of this task's pass.

### 2.11 TASK-0c45cf96345d12a3-s1-t11 — Qualify native typing recovery and prepare BUILD approval

Use the existing owned private-display VSCode harness for full-bound timing and lifecycle/recovery scenarios, retain results and present the completed BUILD after validation.

**Acceptance checks:**
- Current supported native VSCode on an owned private display passes actual prose/CodeMirror caret, footer/Find/selection and Save/Send/Undo/Redo/lock/close/IME behavior. No input targets the user's active desktop; unavailable/skipped native evidence is not a pass.
- Use the original1MiB representative rich and dense-dated notes with20 trusted edits. Prove no per-key whole-document serializer/parse/intent/proof; keep the existing input-to-paint render budget and report the intentional2000ms idle wait separately from worker/proof/apply time. No reduced corpus, fake native clock or raised render bound can substitute.
- Kill/restart the owned host after a durable journal receipt before2000ms, and explicitly recover exact acknowledged text. Native lifecycle/source conflicts/multiple origins/newer pending edits/older ack/IO/corrupt compatibility cases retain source and recovery authority. Confirm all test actors close.
- Finish critical self-review and save native logs/profiles/source hashes/screenshots/test mappings and closure beside LLD. Prepare concrete validated BUILD handoff after successful task validation. Human BUILD approval and packaging/install come afterward; no automatic approval, Marketplace publication, note migration or daemon restart.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| ScratchTypingIdleDeadline | `t9`, `t10` |
| ScratchPendingJournalIdentity | `t2`, `t5`, `t10` |
| ScratchPendingJournalBounds | `t2`, `t3`, `t10` |
| ScratchDeferredCompile | `t4`, `t9`, `t10` |
| ScratchExplicitFlush | `t6`, `t9`, `t10` |
| ScratchJournalRecovery | `t3`, `t4`, `t6`, `t10`, `t11` |
| ScratchMappedTypingPresentation | `t7`, `t8`, `t10` |
| ScratchTypingCaret | `t1`, `t10`, `t11` |
| ScratchBottomMessageRail | `t1`, `t10`, `t11` |
| ScratchTypingNativeQualification | `t11` |
| ScratchTypingRegression | `t10`, `t11` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/standalone/stabilize-scratchpad-typing-anchor-editor-messages-E202612040c45cf96/S001/LLD.md#3-contract-details` — "Approved observer/scheduler/action/renderer contracts: immediate pending identity, off-input compile after2000ms, explicit flush and fixed footer/caret."
- **[[c2]]** `prior-artifact` `docs/standalone/stabilize-scratchpad-typing-anchor-editor-messages-E202612040c45cf96/S001/LLD.md#4-data-model-changes` — "Private v2 pending journal, uncompiled renderer candidates, lazy mapped metadata and message ownership."
- **[[c3]]** `prior-artifact` `docs/standalone/stabilize-scratchpad-typing-anchor-editor-messages-E202612040c45cf96/S001/LLD.md#6-error-paths` — "Bounded capture/IO, stale/gapped/foreign sequence/source races, exact action/recovery safety and retained error handling."
- **[[c4]]** `prior-artifact` `docs/standalone/stabilize-scratchpad-typing-anchor-editor-messages-E202612040c45cf96/S001/LLD.md#3-contract-details` — "Preserve friendly metadata through safe body edits, exact current owner mapping, Find freshness and source/history/selection compatibility."
- **[[c5]]** `prior-artifact` `docs/standalone/stabilize-scratchpad-typing-anchor-editor-messages-E202612040c45cf96/S001/LLD.md#7-test-strategy` — "All11 named test subjects span scheduler/journal/compile/actions/recovery/mapped presentation/caret/footer/native/regression proof."
- **[[c6]]** `prior-artifact` `docs/standalone/stabilize-scratchpad-typing-anchor-editor-messages-E202612040c45cf96/S001/LLD.md#10-ux` — "Approved existing toolbar, visible caret and48px pinned bottom messages, with the editor/recovery region scrolling between them."
- **[[c7]]** `prior-artifact` `docs/standalone/stabilize-scratchpad-typing-anchor-editor-messages-E202612040c45cf96/S001/LLD.md#8-migration` — "Capability readiness before activation; legacy recovery preserved; no per-key base rewrite or unsafe prefix rebase; final human BUILD approval before packaging/install."
