<!-- insrc:artifact LLD-0c45cf96345d12a3-s1 -->

# LLD: STORY-0c45cf96345d12a3-s1 — Stabilize scratchpad typing and anchor editor messages

## Summary

**Epic:** `stabilize-scratchpad-typing-anchor-editor-messages`
**HLD base run:** `wf-1796405098285-tmm1pw`
**HLD effective hash:** `0c45cf96345d...`

Show a clear theme-colored typing caret, keep Markdown compilation and validation off the typing path until a full two-second pause, and display messages in a fixed strip at the bottom of the scratchpad. Text remains immediately editable, pending work remains recoverable, and explicit Save/Send/lock actions can finish their captured edits without waiting for the idle timer. Existing friendly dates, search, selection, native source/history and read-only behavior remain intact.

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

**Does not apply**: Standalone follow-up UX Story; no parent HLD or sibling story ownership. Prior approved compact-date work is a compatibility dependency to preserve.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `observeScratchMarkdown`

```typescript
observeScratchMarkdown(editor: Editor, options: ScratchObservationOptions, onDraft: (draft: ScratchObservedDraft) => void): Promise<{ activate(): void; deactivate(): void; refresh(): void; expedite(sequence: number): boolean; reject(message: string): void }>
```

**Parameters:**
- `editor: Editor` — Existing configured live editor.
- `options: ScratchObservationOptions (extended internally)` — Immediate bounded edit-delta capture and sequence reservation, source/recovery ownership and deferred compilation/proof.
- `onDraft: (draft: ScratchObservedDraft) => void` — Publish only a current compiled/proved candidate.

**Returns:** `Promise<observer controls>` — Same activation/lifecycle/explicit-expedite boundary; no full Markdown serialization in synchronous transaction admission.

**Errors:**
- `capture refusal` when Changed-step frame exceeds bounds or cannot be represented; refuse that transaction before losing the previous edit.
- `checkpoint/refusal` when Replay/serialization/proof is stale, fails or exceeds note limits; retain journal/local Doc and original source.

**Preconditions:**
- Use exact configured schema and existing metadata/canonical transaction guards.
- Native journal capability handshake is ready before enabling new deferred-capture editing.

**Postconditions:**
- Ordinary edit dispatch reserves monotonically increasing draftSeq immediately, captures immutable Doc identity plus changed Step JSON only, marks renderer/native state pending, and publishes a bounded recovery-only journal frame. Do not serialize Markdown, hash/walk the full document, run intent/roundtrip validation or clone full Doc JSON per key.
- One renderer-owned idle deadline is last accepted user input+2000ms. Each edit resets it; no max-wait. Composition keeps the timer suspended until compositionend+2000ms. Selection/host receipts/layout changes do not reset or trigger it. Initialization and explicit action flush are separate immediate paths.
- Reuse an existing configured-codec worker boundary to mirror accepted bounded steps against the canonical base. Mirror step application and journal persistence are not Markdown compilation. The worker compiles latest Doc and computes its intent only after the renderer's idle dispatch or an explicit captured-action request; independent existing browser/native proof remains mandatory before applying source.
- Discard superseded worker replies by pane/epoch/sequence/Doc/base/version; keep one active immutable compile and one latest desired generation. Never start a second two-second delay for the same candidate in another layer. Older work may finish off-thread but cannot apply or paint.
- A compiled checkpoint uses the reserved edit identity, not a newly incremented sequence. The existing full-draft/validate/adopt/ack chain applies only exact current candidate text/base. Creation and source replacements follow their explicit existing authority and cannot be mistaken for ordinary typing.

### 3.2 `ScratchIdleValidation`

```typescript
ScratchIdleValidation<C,R>(options: ScratchIdleValidationOptions<C,R>)
```

**Parameters:**
- `options: ScratchIdleValidationOptions<C,R>` — Reuse one trailing idle scheduler and generation/current checks with a2000ms typing deadline.

**Returns:** `ScratchIdleValidation<C,R>` — Schedules latest candidate and permits exact explicit expedite without periodic background compilation.

**Errors:**
- `superseded/closed` when Candidate no longer owns the epoch/base or pane is disposed; publish nothing.

**Preconditions:**
- Immediate pending identity exists before the timer, independently from compiled Markdown.
- Full document work runs off the input/render task.

**Postconditions:**
- 2000ms is measured from final accepted input, not from host traffic. Continuous typing never starts compilation or full validation.
- Save/Send/lock/Undo/Redo/source-changing asset insertion, and orderly lifecycle capture, expedite only their captured sequence through compile/proof/native acknowledgement. New typing invalidates that action instead of substituting newer bytes.
- Idle validation alone cannot restore a clean state: only exact native acknowledgement clears pending ownership.

### 3.3 `ScratchActionFlush`

```typescript
ScratchActionFlush(state: () => ScratchFlushState, expedite: (sequence: number) => boolean)
```

**Parameters:**
- `state: () => ScratchFlushState` — Includes reserved-but-not-yet-compiled edit sequences as pending.
- `expedite: (sequence: number) => boolean` — Compile the captured immutable candidate immediately and await proof/application acknowledgement.

**Returns:** `ScratchActionFlush` — Existing bounded acknowledgement barrier extended to pre-compilation pending candidates.

**Errors:**
- `changed/unavailable/timeout` when Captured sequence changes, worker/recovery unavailable, or existing deadline expires; keep all unconfirmed edits and refuse action.

**Preconditions:**
- The state getter must never report clean merely because no Markdown checkpoint has been generated.

**Postconditions:**
- Preserve exact-capture semantics and current20s action timeout; asynchronous work never silently becomes a save.
- Lock and lifecycle source/close/delete checks include pending journal work and in-flight durable capture. An orderly close retains admitted journals even if full compilation has not run.

### 3.4 `ScratchEditorPane`

```typescript
ScratchEditorPane(root: HTMLElement, options: ScratchPaneOptions)
```

**Parameters:**
- `root: HTMLElement` — One panel viewport containing toolbar, scrollable editor/recovery content and reserved message footer.
- `options: ScratchPaneOptions` — Existing pane identity and native bridge.

**Returns:** `ScratchEditorPane` — Existing one-view editor with stable layout and visible focus caret.

**Errors:**
- `message overflow` when Long errors use scrollable message content inside the fixed footer; never grow or overlay the document.

**Preconditions:**
- Keep same Milkdown editor and source authority; no second edit mode.
- No eager placeholder/source rewrite while an accepted body edit awaits idle work.

**Postconditions:**
- Root uses a full-height flex column with a nonshrinking toolbar, min-height:0 scrollable scratch-content, and a nonshrinking48px footer (border-box). Footer contains the existing status/day-status live regions; no messages remain above the document. Retained draft/recovery fields live in scrollable content outside ProseMirror, never squeezed into the footer.
- Footer space is reserved for empty/typing/validating/applied/error/projection states and does not change height when text changes. Its content can scroll and is keyboard focusable with an accessible label; assertive errors outrank benign progress and are not overwritten by stale callbacks. Live announcements occur on state transitions, not every keystroke.
- Find viewport/reveal and CodeMirror visible windows intersect the editor scrollport, excluding toolbar/footer. Reveal/typing never places the caret or active match under the footer; preserve cancellation/focus. Root scroll listeners capture inner scrolling.
- Use --vscode-editorCursor-foreground with editor-foreground fallback for existing PM virtual-cursor color and CM cursor borders/caret. Preserve exactly one insertion indicator, focus/selection/IME behavior and native widget selection. Locked/blurred panes show no active editing caret.
- Hold existing friendly label decorations across proved-safe body transactions using ProseMirror's mapped decorations and a lazy source-bound owner mapping; do not publish raw ISO/friendly alternation per key. Invalidate stale Find results immediately; rebuild full dated/Find projections after idle or explicit relevant interaction. Unsafe structural/creation/source changes use existing explicit/fail-open rules rather than fabricating ownership.

### 3.5 `ScratchRecoveryRecord`

```typescript
type ScratchRecoveryRecord = LegacyMarkdownRecoveryV1 | DeferredEditRecoveryV2
```

**Returns:** `versioned recovery record` — Backward-readable full Markdown records plus new privately owned base+bounded step-journal records.

**Errors:**
- `unsupported/corrupt/oversized/gapped journal` when Retain inert records, fail closed for replay, preserve source; never discard as applied or execute arbitrary JSON.

**Preconditions:**
- Extension-owned files remain private, regular/no-follow, bounded, atomic and fsynced as today.
- Replay only the configured ProseMirror schema and allowed registered Step encodings, in the sandboxed codec worker.

**Postconditions:**
- One pane+window+document journal epoch owns exactly one immutable canonical base (Markdown/version/digest/codec fingerprint) and an ordered0..N append-only sequence of frames; each frame belongs to exactly one epoch and declares previous/current sequence, edit id and changed steps. Identity, byte bounds, contiguous order and idempotent duplicate content are checked on receipt.
- Proposed private v2 fields: schemaVersion:2; documentUri/windowSessionId/paneSessionId; epoch; codecFingerprint; base:{version,digest,markdown}; frames:{fromSeq,toSeq,editId,steps}[]; durableThroughSeq; optional compiled checkpoint identity. Do not put the full base/doc in every frame. Per-frame existing2MiB transport cap; base existing1MiB note cap; per-epoch pending journal8MiB cap. Shape/depth/step-count bounds are fixed and tested. Reaching a bound refuses further input before mutation or freezes with explicit retained-text handling on async IO failure; never starts periodic compilation during continuous typing to evade the cap.
- Host acknowledges durableThroughSeq only after the matching atomic/fsynced append. Detached panes retain already accepted writes. Recoverability claims cover durable receipts, with no stronger claim for unreceived/in-flight input than the old draft protocol. A journal never authorizes a source edit.
- Recover v2 by replaying exact contiguous steps against the matching recorded base in the configured worker, then compiling and validating on explicit recovery request. Offer a recovery copy; never automatically apply/rebase over a changed source. Legacy schemaVersion1 records remain readable/discardable unchanged; incompatible future fingerprints stay retained with an actionable diagnostic.
- After a proved native apply-ack, clear only the exact covered prefix/checkpoint and rebase later frames by recorded acknowledged ancestry, never by assuming an older ack covers newer edits. Prefix compaction retains every post-checkpoint frame and original recovery authority.

## 4. Data model changes

### 4.1 `Deferred scratchpad edit journal (proposed private v2)` — new

Document URI1→N window/pane streams; each stream1→1 active epoch/base and1→0..N ordered immutable frames. Stream owns frames exclusively; no cross-pane reuse. Epoch may have0..N compiled checkpoints but only one current candidate/native in-flight application. Durable ack and native apply-ack are distinct. Legacy Markdown recovery is a separate readable v1 variant. Private webview protocol only; no daemon/DB/public IPC schema change.

**Call sites:**
- `vscode-plugin/src/panels/scratch-editor-protocol.ts`
- `vscode-plugin/src/panels/scratch-editor-native.ts`
- `vscode-plugin/src/panels/scratch-editor-provider.ts`
- `vscode-plugin/src/panels/scratch-editor-recovery.ts`
- `vscode-plugin/src/panels/scratch-editor-state.ts`

### 4.2 `Uncompiled renderer candidate` — invariant-change

Reserved draftSeq/epoch/base/immutable Doc reference becomes dirty immediately before Markdown exists. Compiling/proving/applying/acknowledged are separate states. Late old checkpoints cannot clear newer pending edits. Local source replacement/conflict/close guards treat this state as pending.

**Call sites:**
- `vscode-plugin/src/panels/scratch-markdown-milkdown.ts`
- `vscode-plugin/src/panels/scratch-editor-state.ts`
- `vscode-plugin/src/panels/scratch-action-flush.ts`
- `vscode-plugin/src/panels/scratch-editor-webview.ts`

### 4.3 `Mapped dated presentation` — invariant-change

Reuse existing source-bound date metadata plus PM transaction maps during safe body edits. Store the source baseline, exact current Doc identity and mapping prefix lazily; resolve a selected/visible owner on demand instead of cloning/rechecking every label per key. Stable widget identity must not depend on stale source positions. Rebuild/compact the mapping in the yielded idle rebuild. Bound retained maps by the same journal budget. Metadata edits stay guarded; stale/unsafe mappings refuse and trigger existing explicit repair rather than silently rewriting source.

**Call sites:**
- `vscode-plugin/src/panels/scratch-dated-projection.ts`
- `vscode-plugin/src/panels/scratch-editor-webview.ts`
- `vscode-plugin/src/panels/scratch-markdown-milkdown.ts`

### 4.4 `Bottom editor message rail` — invariant-change

One pane owns one fixed48px footer; existing primary and day/projection message nodes are children with preserved severity/liveness. Toolbar/footer do not scroll; editor/recovery content scrolls between them. Text changes alter only footer contents, not document geometry. This replaces top messages without adding a second message store, history panel or duplicated messages.

**Call sites:**
- `vscode-plugin/src/panels/scratch-editor-webview.ts`
- `vscode-plugin/src/panels/scratch-editor.css`

## 5. Diagrams

- [ER model](./er-model.html)
- [Sequence diagram](./sequence-diagram.html)

## 6. Error paths

**Error cases**

- **Journal persistence/receipt fails while newer local edits exist** (recoverable)
  - Detection: Native retain/atomic append/fsync rejects or a bounded receipt deadline expires; renderer tracks highest sent and durably acknowledged sequence separately.
  - Response: Freeze further edits with the existing retained-text path, keep the last safe canonical source and every persisted/local pending candidate, and report one footer error. Explicit recovery capture may compile by user action; never claim clean, silently discard an old journal, or repeatedly compile while typing.
  - User impact: Editing pauses with recoverable text; no source overwrite.
- **Journal gap, duplicate mismatch, wrong epoch/base or unsupported Step encoding** (recoverable)
  - Detection: Compare exact URI/window/pane/epoch/fingerprint/base identity and contiguous prior sequence; parse allowed step type/depth/count/UTF8 bounds and idempotent duplicate content before accepting a frame.
  - Response: Retain inert evidence and reject replay/application; request reopening/recovery rather than guessing missing edits. Admit at most1024 steps/frame and64 JSON nesting levels within the existing2MiB frame budget; these are hard input boundaries.
  - User impact: Actionable footer diagnostic; current source remains unchanged.
- **Compiled checkpoint fails fidelity/limits or is superseded** (recoverable)
  - Detection: Configured worker replay, compile/intent verification or existing browser/native admission fails; pane/epoch/base/Doc/sequence no longer matches.
  - Response: Never apply or paint obsolete output. Keep journal and local immutable Doc; current unsafe checkpoint goes to retained-text recovery and older stale work is dropped. A note-size refusal discovered on idle does not erase the edit journal; an explicit bounded plain-text recovery copy is still available.
  - User impact: Unconfirmed edits remain recoverable; no rollback to an older typing generation.
- **Source replacement/older native ack races pre-compilation edits** (recoverable)
  - Detection: Renderer/native state sees a newer reserved sequence or a changed canonical version/digest outside exact acknowledged ancestry.
  - Response: Keep pending state and journal. Matching older ack advances only its proved prefix; later frames retain their own base ancestry. Unrelated source changes freeze conflict and never overwrite local Doc.
  - User impact: Resolve conflict/recovery explicitly.
- **Safe dated presentation cannot be mapped across an edit** (recoverable)
  - Detection: A transaction deletes/crosses protected ownership, a lazy map lacks exact before/after Doc identity or a source-replacement/creation operation changes metadata.
  - Response: Use existing source/metadata refusal or explicit rebuild path. Never leave stale mapped Find/selection authoritative. Do not repeatedly toggle friendly/raw dates during admitted ordinary body typing; unsupported structural edits fail explicitly rather than guessing.
  - User impact: Stable normal typing; unusual unsupported operation reports a clear footer error.
- **Very long or simultaneous status/error text** (recoverable)
  - Detection: Message state changes severity/origin; footer content exceeds48px.
  - Response: Keep the footer height and editor viewport fixed. Preserve all relevant messages in its keyboard-scrollable region, announce fresh errors once, and prevent late progress callbacks from clearing unrelated active errors.
  - User impact: Messages remain readable without moving or covering the document.
- **Worker/assets/protocol capability missing** (recoverable)
  - Detection: Opening handshake, configured codec fingerprint or worker readiness fails.
  - Response: Do not enable the new deferred path without its recovery contract. Keep canonical source intact, retain compatible recovery records and offer the existing text-editor fallback.
  - User impact: Explicit failure instead of eager-compilation fallback disguised as the requested UX.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Continuous typing beyond many2000ms intervals, paste, IME and a keystroke at1999ms | Immediate edit display and bounded delta capture only; zero full Markdown compile/validation starts until2000ms after final accepted input/compositionend. Superseded checkpoints cannot publish. Big paste is bounded by changed payload, not a full-document scan. |
| Save/Send/lock/Undo/Redo/close before2000ms | Explicit action captures latest reserved sequence, expedites compilation/proof once, waits for exact native acknowledgement and refuses on new typing. Recoverable pending state exists even before Markdown exists. No automatic Send or false save. |
| Same Doc selection/layout/host-receipt traffic without typing | Does not reset deadline or cause repeated compilation. Dated collapse uses mapped presentation/windows only. A deliberate Find query may rebuild its read-only live search projection without authorizing source edits. |
| A dated note edited in an existing block, explicit new dated entry and literal/failure fallback | Normal body typing retains friendly labels/collapse preferences with mapped positions. Original timestamp identity/precision is unchanged. Explicit creation runs its governed transaction after flushing pending work; canonical replacements/invalid input keep existing diagnostics and guarded fallback. |
| Two panes/windows, closing during IO and crash after a durable receipt | Independent journal epochs/receipts never cross-acknowledge. Accepted persistence completes after detach. Explicit recovery reconstructs exactly the last acknowledged contiguous prefix; incompatible/corrupt records remain retained and are not auto-applied. |
| 280/320/900px panes,100/200% zoom and light/dark/high-contrast themes | Caret is theme-visible in focused editable prose and CodeMirror, no active caret when locked/blurred. Toolbar and48px footer stay fixed; document/recovery region scrolls. Footer/header changes do not move a stable selection, title or caret, and Find matches are not occluded. |
| Multiline error, progress plus projection diagnostic, empty state and retained recovery text | Footer space is constant in every state, text is keyboard-scrollable and accessible, and recovery fields stay outside the document in its scroll region. No top-of-editor message insertion. |

**Invariants to preserve**

- Existing configured codec proof, native TextDocument authority, exact sequence/base/version/ack ownership and action barriers remain mandatory. Journal durability never grants source application. [[c1]]
- Pending pre-validation edits remain recoverable and isolated by document/window/pane; source conflicts retain local text. Legacy recovery remains readable. [[c2]]
- Protected dated metadata, friendly label/Find/visible selection behavior, explicit clicked Send and current read-only/IME modes remain intact. [[c1]]
- No direct provider/network access, daemon/DB mutation, second editor view or untracked UI mode is introduced by this typing UX change. [[c2]]

## 7. Test strategy

**Test framework:** `Node22 repository-owned test coordinator with node:test/strict assertions, existing configured Milkdown/ProseMirror and real CodeMirror browser fixtures, packaged codec/validation workers and trusted CDP keyboard/pointer input. Native VSCode qualification uses the existing private-display owned host harness, never the user's desktop. Only scheduler unit tests use a controlled clock; integration/live timing and retained evidence use real deadlines.`

**Test levels**

- **unit** — Prove exact2000ms trailing scheduling, immediate pending identity and bounded versioned journal admission.
  - Subjects: `ScratchTypingIdleDeadline`, `ScratchPendingJournalIdentity`, `ScratchPendingJournalBounds`
  - Fixtures: `Existing ScratchIdleValidation test clock: inspect at1999ms,2000ms, reset by new input and no max-wait under continuous typing; explicit expedite once, host receipt not resetting deadline, dispose/cancellation.`, `Journal duplicate/gap/base/pane/fingerprint/codec/step/depth/count/byte limits; older ack cannot clean newer uncompiled edits; source conflicts freeze without dropping frames.`
- **integration** — Prove full compilation is truly off the typing path and existing actions/recovery remain exact.
  - Subjects: `ScratchDeferredCompile`, `ScratchExplicitFlush`, `ScratchJournalRecovery`, `ScratchMappedTypingPresentation`
  - Fixtures: `Spy on the actual configured serializer, full parse/intent/validation and compiler worker starts. During a real continuous edit burst their counts remain zero; exactly one latest-candidate compile begins after2000ms idle. Step mirroring/persistence counts are tracked separately.`, `Real observer/native controller and worker with delayed/out-of-order responses, mixed in-flight older ack/new edits, Send/Save/lock/close before idle, and simulated current failure. Assert native proof/adopt/ack remains required, source/history unchanged until exact application.`, `Private recovery store with durable receipts, detached pane completion, partial writes/IO failure, malformed journal and legacy schemaVersion1 records. Explicit v2 recovery replays recorded base/steps to exact text; no auto-apply or cross-pane overwrite.`, `Accepted body typing keeps friendly date label DOM/text stable; no repeated raw/friendly toggles or full dated/Find scans per key; selected-date mapping and collapsed-day reveal remain source-bound.`
- **integration** — Verify visible caret, stable footer geometry and accessibility under actual browser input.
  - Subjects: `ScratchTypingCaret`, `ScratchBottomMessageRail`
  - Fixtures: `Trusted typing in focused prose and actual CodeMirror under light/dark/high-contrast editorCursor token palettes; inspect cursor color/rect at insertion point and blink-visible interval, with locked/blurred/IME/read-only regressions. Detect duplicate native/virtual indicators.`, `Actual editor with toolbar/scrollport/footer at280/320/900px and100/200% zoom; footer48px unchanged for empty/progress/error/day messages. Send multiline text and late stale progress; measure title/caret/content rect and scroll position unchanged. Keyboard-scroll long footer, screen-reader role semantics, recovery fields outside ProseMirror and all bottom controls/hit targets reachable.`, `Find/reveal and CM windows clipped to scrollport, target/caret visible above footer, selection/copy/explicit Send preserved while inner scroll and status transitions occur.`
- **live** — Qualify real native host lifecycle and typing responsiveness at the existing full note bound.
  - Subjects: `ScratchTypingNativeQualification`
  - Fixtures: `Owned private X11 display/current supported VSCode,1MiB representative rich and dense-dated notes with20 trusted edits. Record input-to-paint and main-thread traces showing no per-key full serialization/parse/digest/validation. Keep existing render budget; report2000ms deliberate idle delay separately from compilation/proof/apply duration rather than pretending it is paint latency.`, `Kill/restart the owned extension-host scenario after a journal durable receipt but before2000ms; explicit recovery reconstructs exact last acknowledged sequence. Native close/Save/Send/Undo/Redo/lock/IME and concurrent source change cases retain safety. No reduced fixture bound or altered integration clock passes this qualification.`
- **contract** — Preserve established scratchpad behavior outside the requested UX change.
  - Subjects: `ScratchTypingRegression`
  - Fixtures: `Existing source/transport/candidate/proof/worker/native recovery/state/action tests; toolbar/lock/assets/rollback; compact dates/Find/selection/guard/creation/view; code focus/mode/history. Amend only intentional300→2000ms timing and top-message→footer expectations; never weaken source bytes/fidelity or close guarantees.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `ScratchTypingCaret` |
| `ac2` | `ScratchTypingIdleDeadline`, `ScratchDeferredCompile`, `ScratchTypingNativeQualification` |
| `ac3` | `ScratchBottomMessageRail` |
| `ac4` | `ScratchPendingJournalIdentity`, `ScratchPendingJournalBounds`, `ScratchExplicitFlush`, `ScratchJournalRecovery` |
| `ac5` | `ScratchMappedTypingPresentation`, `ScratchTypingRegression` |
| `ac6` | `ScratchTypingNativeQualification`, `ScratchTypingRegression` |

## 8. Migration

**State before:** c1/c2 discovery: ordinary transaction admission serializes the complete Doc synchronously; full-string pending drafts are immediately retained and validated after300ms; dated rebuilding defaults100ms. Native/state/action/recovery logic assumes a Markdown string already exists. Existing status/day-status nodes precede the editor; Crepe suppresses native caret and derives its replacement color from the outline token.

**State after:** Immediate text paint and bounded per-edit recovery capture remain independent from a2000ms trailing full compilation/proof. Theme cursor styling makes the existing insertion caret visible. One reserved48px bottom message rail replaces top messages, with the editor/recovery region scrolling between header and footer. Friendly metadata remains stable during safe body typing; existing native source/proof authority is retained.

**Zero downtime:** no — **Data rewrite:** no

**Steps**

1. Approve this integrated LLD and saved footer/caret preview, then produce the implementation plan and named test mappings. No runtime change before the tracked build. — ↩ rollbackable
2. Add the private deferred-journal capability/version handshake and backward-readable recovery variant before enabling deferred capture. Persist one immutable base header and separately bounded immutable frame files by existing private/no-follow/atomic/fsync rules, not a reserialized full base or growing frames array per key. Old Markdown recovery files remain untouched. — ↩ rollbackable
3. Introduce reserved pending sequences and exact journal receipts alongside existing native proof/actions. Make source/close/delete/selection capture treat uncompiled edits as pending; preserve original epoch base and frame history while newer edits exist. Do not rebase/drop an older prefix during typing. Compact/reset the epoch only after a proved current checkpoint covers all pending frames, or by an explicit verified ancestry-preserving recovery operation. — ↩ rollbackable
4. Switch ordinary typing to bounded delta capture plus the single2000ms compile/validation deadline; preserve explicit-action expedite and native apply acknowledgements. Maintain mapped dated presentation until yielded idle rebuild, and verify worker generations reject stale output. Enable only after recovery and action contracts are qualified together. — ↩ rollbackable
5. Move existing message nodes into the fixed-height footer and constrain the editor scrollport; apply theme cursor token styling and viewport-aware Find/reveal. Save generated UX/sequence/ER companions and clean HTML/PNG preview beside this design. — ↩ rollbackable
6. Run owned Node22 targeted/browser/native timing/recovery qualification and critical self-review. Present validated BUILD for human approval, then package/install locally on request. Rollback code may restore the old capture path, but preserve new journal files for a compatible build to recover rather than deleting or misreading them. — ↩ rollbackable

**Backward compat:** No note-file, source timestamp, public daemon IPC, graph, DB, index or registry migration. Existing schemaVersion1 Markdown recovery stays readable and unchanged. The bundled private host/webview handshake distinguishes new deferred capture; unknown versions fail closed with retained records. A code rollback does not remove v2 journals or pretend an old reader can recover them; re-enable a compatible version to recover. Already-running older panes retain negotiated behavior until reopened/reloaded rather than mixing two capture protocols in one epoch.

## 9. Alternatives considered

### 9.1 a1: Timer and CSS only

Set validation debounce to2000ms and move/color existing UI while keeping eager Markdown capture.

Reuse the current string-backed observer as-is, changing only its idle delay and renderer styles/footer. This is the smallest patch but retains full-document serialization in filterTransaction and100ms derived-view rebuilding, so it cannot satisfy actual compile-after-pause or stable typing.

**Rejected because:** Leaves eager full-document serialization and derived-view churn in the typing path; fails true compile-after-pause.

### 9.2 a2: Deferred compilation with pending-edit journal — **CHOSEN**

Capture bounded edit deltas immediately; compile/validate the latest immutable candidate only after2000ms idle or an explicit flush.

Extend the existing observer/scheduler/state/native recovery bridge with a private versioned incremental edit journal bound to pane/base/sequence. Keep edit capture and durable pending ownership independent from Markdown compilation. Reuse current proof/adoption and action acknowledgement after a compiled checkpoint exists. Map existing presentation across safe body edits without full reclassification while typing. Keep one theme-visible caret and a fixed-height footer message rail.

### 9.3 a3: Renderer-only delayed snapshot

Retain an unsaved ProseMirror document locally and send a complete draft after two seconds.

Do not compile or notify the native controller until the timer fires. Store the latest immutable Doc only in the pane and add lightweight dirty markers to close/source checks, forcing compilation for explicit actions. Theme the caret and move messages to the footer.

**Rejected because:** Renderer-only pre-idle state silently weakens existing durable pending recovery under crash or continuous typing.

## 10. UX

- [UX mock](./ux-mock.html)

## 11. References

- **[[c1]]** `analyze-bundle` `context.assemble: observer scheduler and action-flush reuse boundaries` — "Graph and direct-source discovery identify eager observer capture, idle scheduling and exact native action ownership."
- **[[c2]]** `analyze-bundle` `context.assemble: native-protocol-recovery` — "Native protocol/recovery and caret/message surfaces need compatibility when Markdown does not yet exist."
- **[[c3]]** `stakeholder` `User UX feedback in this session` — "Show a cursor while typing; compile/validate after2 seconds of typing pause; fixed messages widget at the panel bottom."
- **[[c4]]** `prior-artifact` `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/BUILD.md` — "Preserve approved compact headings, source-bound friendly dates, Find/copy/explicit Send and metadata safety."
- **[[c5]]** `code` `vscode-plugin/src/panels/scratch-markdown-milkdown.ts:108` — "Current filterTransaction serializes a full Markdown draft before admission."
- **[[c6]]** `code` `vscode-plugin/src/panels/scratch-idle-validation.ts:27` — "Current due time is now+300ms."
- **[[c7]]** `code` `vscode-plugin/src/panels/scratch-editor-webview.ts:177` — "Current status/day-status nodes precede the editor root."
- **[[c8]]** `code` `vscode-plugin/node_modules/prosemirror-virtual-cursor/style/virtual-cursor.css` — "Native caret is transparent while the virtual cursor is enabled; color must come from visible theme cursor styling."
