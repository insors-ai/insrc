<!-- insrc:artifact LLD-dd79c32976299859-s2 -->

# LLD: STORY-dd79c32976299859-s2 — Answer navigable questions and submit a group

## Summary

**Epic:** `present-structured-q-chat`
**HLD base run:** `wf-1796571249933-9yx9h5`
**HLD effective hash:** `9521208c7dee...`
**Tracker:** [insors-ai/insrc#555](https://github.com/insors-ai/insrc/issues/555)

S002 adds an inline question card to the existing chat pane: one question directly, or labelled tabs for a group, with native yes/no, radio, checkbox and freeform controls. Edits remain visible while the host acknowledges them; only explicit icon actions submit the whole group, reject it or cancel it. This story demonstrates the interaction against S001's memory store; durable recovery and sending the response to an agent remain S003/S004 work, so production authoring stays disabled. Transport reserves bounded metadata space independently of request/answer limits, including long Unicode scope identifiers.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Diagrams](#5-diagrams)
6. [Interaction with shared contracts](#6-interaction-with-shared-contracts)
7. [Error paths](#7-error-paths)
8. [Test strategy](#8-test-strategy)
9. [Migration](#9-migration)
10. [Alternatives considered](#10-alternatives-considered)
11. [UX](#11-ux)
12. [References](#12-references)

## 1. Epic impact analysis

**Stories covered:** `s1`

S001 is approved/completed and supplies sc1/sc2/sc5 in src/shared/chat-qa.ts, schema, validation and memory-state modules. All seven tasks validated; 779 tests across 20 files plus builds/typechecks/bundle passed at f118ff40741971779ed37ba50aafd418e44788de. Consume exact question/feedback modes, bounded canonical JSON, false/omission semantics, conditional draft CAS, immutable terminal/delivery state and defensive copies. Preserve latest fixes: session-history resolution-id uniqueness and exact-limit payload framing. Its optional decoder/checkpoint plumbing and inert candidates must remain unchanged and production authoring stays disabled. S001 browser probe established import boundaries only, not CSP or rendering; S002 must qualify actual nonce-shell renderer/keyboard/theme/performance paths. No direct browser import of the Ajv-compiling facade is assumed safe. Existing forced-exit limitation is chat-panel only, disclosed in evidence; extend existing coverage without claiming it resolved. No new persistent head, file mutation, queue admission or provider continuation belongs to S002.

**Sources:**
- docs/epics/present-structured-q-chat-E20261206dd79c329/S001/BUILD.md
- docs/epics/present-structured-q-chat-E20261206dd79c329/S001/TESTS.md
- docs/epics/present-structured-q-chat-E20261206dd79c329/S001/LLD.md
- docs/epics/present-structured-q-chat-E20261206dd79c329/S001/evidence/SELF-REVIEW.md
- docs/epics/present-structured-q-chat-E20261206dd79c329/S001/evidence/qualification.json
- src/shared/chat-qa.ts

## 2. HLD context

> See **HLD-dd79c32976299859** § 2. Framework summary

**Rollout phase:** Phase B — navigable answer widget
**Owns:** `sc3` (Targeted widget projection and action protocol)
**Consumes:** `sc1` (Versioned Q&A request and response vocabulary), `sc2` (Revisioned request aggregate and conditional mutation port), `sc5` (Delivery intent and session queue barrier)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Pure schema/type vocabulary, deterministic validation/transitions, bounded assistant-envelope decoding and provider-neutral authoring instructions; legacy marker compatibility fixtures. No production question authoring is enabled until the full epic qualifies. Memory mutation binding establishes the consumer contract; physical durable storage and provider continuation are downstream. — owns `sc1`, `sc2`, `sc5`
- `s3`: File-backed conditional mutations, session head merging under lock, normal restore/rehydration, reference projections, stale-window conflicts, preserved unknown-version data and older-writer refusal. No CLI dispatch is implemented here. — owns `sc4`
- `s4`: Queue barrier, unique internal outcome continuation, reconciliation and process/delivery proofs, native-provider qualification, final authoring enablement and end-to-end compatibility. It preserves existing queue concurrency scope, tool-permission authority and workflow approval gates.

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `QaClientAction`

```typescript
type QaClientAction = { type: 'qa-draft'; target: QaViewTarget; expectedRevision: number; editId: string; questionId: string; answer: QaAnswer | null; activeQuestionId: string } | { type: 'qa-resolve'; target: QaViewTarget; expectedRevision: number; resolutionId: string; outcome: QaOutcome };
```

**Parameters:**
- `action: unknown` — Version-1 channel payload validated as a closed action, including the full request target and bounded ids/values.

**Returns:** `QaDraftAck | QaStateMessage` — Ack only after QaStore mutation succeeds; authoritative state and issues on rejection or resolution.

**Errors:**
- `invalid` when Unknown fields, malformed schema, unsafe sizes, question ids or unsupported message version.
- `stale/not-owner` when Wrong compound target/view/revision, conflicting edit retry or terminal record.

**Preconditions:**
- Host has an injected QaStore and a trusted current repo/session/view target; browser/model ids grant no authority.
- S002 test/demo binding is explicit and omitted from production candidate routing.

**Postconditions:**
- Only qa-resolve can create a terminal outcome; selection, typing and tab navigation only patch drafts.
- Host serializes all mutations per record, consumes sc2 CAS and never invokes runTurn, permission decisions or workflow approval.

### 3.2 `QaProjection`

```typescript
interface QaProjection { target: QaViewTarget; record: QaRecord; editable: boolean; saveState: 'saving' | 'saved' | 'error'; issues: readonly QaValidationIssue[] }
```

**Parameters:**
- `record: QaRecord` — Defensive snapshot read from the injected sc2 store, never a webview-supplied authority.

**Returns:** `QaStateMessage` — Targeted complete base snapshot; renderer overlays only newer local edits and does not overwrite them with a late projection.

**Errors:**
- `unsupported` when Uninterpretable record, foreign target or unsupported envelope; preserve local input and show read-only error.

**Preconditions:**
- Host validates record identity and current view; renderer accepts only its active compound target and monotonic revision.

**Postconditions:**
- Resolved, blocked, preparing or non-owner records have no editable controls.
- Memory-only demo says Saved in this session and Outcome recorded; it never claims durable save or agent delivery.

### 3.3 `QaDraftAck`

```typescript
interface QaDraftAck { type: 'qa-ack'; target: QaViewTarget; editId: string; savedRevision: number }
```

**Parameters:**
- `editId: string` — Correlates exactly one immutable in-flight draft command and its local edit sequence.

**Returns:** `QaDraftAck` — Persisted-by-port acknowledgement; in S002 this means memory commit, not disk durability.

**Errors:**
- `stale` when Foreign edit id/target or regressing revision; never clear dirty state on a mismatched acknowledgement.

**Preconditions:**
- Store mutation succeeded before acknowledgement; bounded duplicate receipts return prior acknowledgement only for identical payload.

**Postconditions:**
- Browser updates base revision, clears only edits included in this command and sends the next queued/coalesced question edit.
- Late acknowledgements never resurrect editable terminal controls or replace newer text.

### 3.4 `renderRegistryWebviewSource`

```typescript
renderRegistryWebviewSource(): string
```

**Returns:** `string` — Existing nonce-executed renderer factory extended with a private QA renderer and state-update sink.

**Errors:**
- `render-degradation` when Missing sink or malformed projection produces an inert diagnostic without fallback to legacy selection or agent-authored HTML.

**Preconditions:**
- No eval/new Function, runtime Ajv facade import, remote assets or unsafe-eval CSP relaxation in the webview.

**Postconditions:**
- Stable keyed native controls preserve focus, selection range, IME composition and scroll during acknowledgement updates.
- Action buttons are monochrome icons using currentColor with accessible names/tooltips; tab and option labels remain text.

## 4. Data model changes

### 4.1 `sc3 wire types and host controller` — new

Proposed files vscode-plugin/src/chat/qa-widget-protocol.ts and vscode-plugin/src/chat/qa-widget-controller.ts (new, not existing discoveries). Extend the existing Envelope-v1 WebviewToHost/HostToWebview unions with HLD QaViewTarget/QaClientAction/QaProjection/QaDraftAck/QaStateMessage exactly; no sc1/sc2/sc5 wire changes. Runtime action guards run only in the extension host and reuse exported sc1 fragments plus sc2 validation. Copy and bound fields before traversing them; reject unknown keys/versions and invalid ids/revisions. Bound action overhead separately from its <=256KiB sc1 outcome: allow up to 32KiB transport metadata. Bound full projection as request+draft+terminal components with <=3*256KiB+128KiB total, with at most 128 issues and <=32KiB canonical JSON for the issue list. This metadata allowance covers the complete target and repeated record identity (repoKey/sessionId/originTurnId up to 1024 Unicode code points each), JSON escaping, revision/date/resolution/delivery headers and issues; do not spend it on sc1 components. Preserve sc2 Unicode code-point bounds for consumed metadata, not UTF-16 code units. Each request, draft-answer array and terminal response retains its own <=256KiB canonical limit; answer/comment text retains <=16KiB UTF-8. Unknown fields, malformed metadata and aggregate over-budget frames are refused. Boundary fixtures include long CJK/emoji and JSON-escaped control ids, simultaneous near-maximum components and maximum delivery metadata; never log answer values. Target equality binds repoKey/sessionId/originTurnId/requestId/requestHash/viewGeneration. One controller belongs to one host view/session and references 0..N existing record identities; it owns no new canonical records. Each projection references exactly one sc2 record; ownership/cardinality of the record/request/questions/draft/terminal/delivery remain S001/HLD's model. S003 replaces the injected memory port with its durable port; S004 supplies admissions and dispatch, without controller/provider coupling.

**Call sites:**
- `vscode-plugin/src/chat/protocol.ts`
- `vscode-plugin/src/chat/chat-panel.ts`
- `src/shared/chat-qa.ts`

### 4.2 `Private draft reconciliation and terminal intent` — new

Proposed private renderer state in vscode-plugin/src/chat/qa-widget-renderer.ts: canonical base revision/snapshot, per-question local edit sequence and dirty overlay, active tab, one in-flight immutable qa-draft command and coalesced queue of <=32 question edits. Rendering is immediate; each edit schedules one question patch without full-group validation. Composition input is displayed locally and sent after compositionend; ordinary input is coalesced to the next animation/task tick. Host serializes operations and emits a QaStateMessage on both success and refusal, with QaDraftAck only after success. Maintain <=64 identical-command receipts per current view for retry dedupe; receipt eviction is safe because stale revisions never apply twice. Browser retries the identical editId/payload after a bounded lost-ack wait, never silently retries a changed command under the same id. A matching state at the ack revision can refresh base but cannot clear newer overlay edits. A stale conflict preserves local text, shows error and offers an icon-only explicit reload of authoritative state; do not auto-overwrite another writer's answer. Save failure keeps drafts and blocks Submit until retry/reload. An explicit terminal click freezes its intent. Submit freezes final visible answers, flushes all queued edits and waits for acknowledgements. Reject/Cancel instead fence unsent draft writes, wait for the one in-flight mutation to settle, and read the latest revision without requiring valid answers. Each then constructs only its corresponding sc1 outcome, uses the latest acknowledged revision and a fresh crypto-random resolutionId, and sends exactly one qa-resolve; successful store resolve is required even for non-answer outcomes. Repeated click disabled; lost reply retries identical resolution/outcome. Submit failures retain the entire overlay and focus the first host issue. Reject/Cancel bypass requiredness and never fabricate answers; users may enter optional terminal feedback in an icon-toggled textarea before clicking. No automatic timeout, close, blur or panel switch resolves a group. Detach invalidates view targets; S002 only guarantees draft retention within the memory binding lifetime, not restart recovery.

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts`
- `vscode-plugin/src/chat/render-registry.ts`
- `src/shared/chat-qa.ts`

### 4.3 `Inline QA view and accessible states` — new

Render one directly labelled question for a single item; for groups use a horizontal scrollable tablist ordered exactly as the request, with question titles, required/optional and completion text accessible to assistive tech. Roving tabindex: Left/Right/Home/End move tab focus, Enter/Space activates; ordinary Tab enters the active panel. Native radio groups represent fixed Yes/No and single choices; checkboxes represent multiple choices with selection bound hint. Text uses labelled textarea. feedback comment adds optional accompanying textarea; alternative is an explicit mutually exclusive Other response radio plus textarea. Inactive local mode buffers may retain text while toggling but only the active value is serialized; comment never accompanies an alternative. No preselected answer. All-optional empty Submit is valid; false remains a real answer. Add inline aria-describedby errors, aria-invalid only after relevant validation, polite saving/status region and submit-failure focus to the first invalid question/tab. Submit remains reachable when incomplete so it can explain errors; disable terminal actions only while committing, read-only, unsaved error or non-owner. Footer includes icon-only Submit (send/check), Reject (circle slash), Cancel questions (x), optional-feedback toggle and explicit retry/reload when needed. Every action has title/aria-label and visible focus; SVG paths are fixed source/currentColor, never agent-provided. Use existing VS Code input/button/editor/foreground/focusBorder/error theme tokens, high-contrast borders, native font and compact spacing; no hardcoded accent color or external font/icon fetch. Stable controls update in place; no full-root replacement or focus jump on ack, and Enter in textarea inserts a newline. Summary after terminal shows explicit Submitted/Rejected/Cancelled plus original question/option labels, active answers/comments/omissions and delivery status mapped from sc5. It is immutable and cannot act as tool/artifact approval. Candidate events alone never mount controls. Demonstrate via dependency-injected test/development fixture in the existing chat shell, without new production command/setting.

**Call sites:**
- `vscode-plugin/src/chat/render-registry.ts`
- `vscode-plugin/src/chat/chat-panel.ts`
- `vscode-plugin/src/chat/protocol.ts`

### 4.4 `S002 UX and interaction source definitions` — new

The generated S002 UX companion must show a single required yes/no question; a multi-tab group with radio/checkbox/text/alternative modes and icon-only group actions; saving/error state with retained text; and immutable rejected/cancelled/submitted summaries. A sequence companion must show edit -> local paint -> targeted draft -> store CAS -> ack/state -> explicit terminal click -> Submit flush or Reject/Cancel fence -> outcome validation -> terminal+ready atomic commit -> immutable projection, with refusal paths preserving drafts. Source definitions belong in the lifecycle artifact; generated mocks stay alongside S002/LLD.md. Existing HLD mock is upstream context, not proof of native DOM behavior. Relationship prose above suffices for the unchanged domain model; no ERD required.

**Call sites:**
- `vscode-plugin/src/chat/render-registry.ts`
- `vscode-plugin/src/chat/chat-panel.ts`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc3` | implements | Own targeted widget action/state/ack types and host/renderer reconciliation, with stable keyed DOM, native themes and keyboard behavior. Preserve HLD interface fields; private transport receipts and rendering state do not become canonical records. |
| `sc1` | consumes | Host reuses schema fragments, QaRequestV1/QaOutcome validators and exact question/feedback rules. Browser imports types only and applies no independent authoritative schema/semantic catalog; complete group validation occurs only on explicit Submit. |
| `sc2` | consumes | Inject QaStore read/mutate and use QaHostStore.memory only in controlled fixture setup with trusted admission/activation proofs. Honor CAS, immutable terminal, unique historical resolution ids and no-mutation refusals. S002 does not call commitHost from a webview action. |
| `sc5` | consumes | Display ready/running/completed/blocked status faithfully without dispatching, creating queue rows, clearing barriers or altering delivery. S002 memory outcome says recorded, never sent. |

## 7. Error paths

**Error cases**

- **Malformed action, unsupported version or oversized transport** (recoverable)
  - Detection: Host validates Envelope v1 and closed sc3 action fields before store access, independently bounding payload fields and envelope overhead; target ids/revisions and answer/outcome pass existing sc1/sc2 checks. Enforce action metadata 32KiB, projection metadata 128KiB and issue-list canonical JSON 32KiB separately from sc1 component limits.
  - Response: No mutation or ack; send a bounded targeted read-only/error projection when a valid target is available, otherwise ignore/log reason only.
  - User impact: Current answers remain visible; no fallback to legacy selection, tool grant or automatic submission.
- **Wrong session, request hash, view generation or stale revision** (recoverable)
  - Detection: Compare complete target with the trusted active host context, then consume sc2 not-owner/stale result and its current snapshot.
  - Response: Discard foreign replies. For an owned conflict retain dirty overlay, show authoritative base as conflict and offer explicit Reload authoritative answers (discards local edits) icon. Never silently overwrite local or other-view edits.
  - User impact: User sees the conflict and chooses recovery; terminal state cannot become editable.
- **Draft ack lost, delayed, duplicated or payload changed under the same edit id** (recoverable)
  - Detection: Renderer checks target/editId/savedRevision against its single immutable in-flight command; controller checks bounded receipt cache payload fingerprint and current store revision.
  - Response: Retry identical draft once after the configured bounded wait, then retain dirty/error state and expose explicit retry. Identical cached retry receives prior ack; changed-payload reuse is refused. Evicted stale receipts return current state without applying again. Late state/ack cannot erase newer overlay sequences.
  - User impact: No lost keystrokes, false Saved badge or repeated mutation; typing remains immediate.
- **Submit contains missing or invalid required answers** (recoverable)
  - Detection: After flushing the final local snapshot, host runs QaOutcome.validate against the immutable saved request and latest revision.
  - Response: No resolve mutation; show question-scoped issues, activate/focus first invalid question and keep all local answers. Optional omissions and false retain existing semantics.
  - User impact: User can correct the group; no individual answer is sent.
- **Port mutation or projection delivery fails** (recoverable)
  - Detection: Handle typed storage/unsupported refusal, rejected promise, or missing acknowledgement within bounded wait; never treat postMessage success as save success.
  - Response: Retain local text, show saveState error and retry/reload actions; do not ack failure. Submit stays blocked until its final draft snapshot is acknowledged. Non-answer resolution still requires a successful atomic store resolve.
  - User impact: No success claim until the store accepts; no error logs contain answer bodies.
- **Terminal click races typing, IME, pending drafts or another terminal** (recoverable)
  - Detection: Controller's per-record sequence and renderer terminal-intent latch reject late input/duplicate clicks; active composition is ended without inventing a selection.
  - Response: Submit freezes final visible values and flushes all drafts before one resolve. Reject/Cancel fence queued unsent draft writes, wait for the one in-flight mutation to settle, read the latest revision and resolve only their non-answer outcome; invalid/incomplete answers do not prevent declining. Keep local buffers until the terminal commit is acknowledged. Lost resolve reply retries the exact same resolutionId/outcome; changed terminal conflicts.
  - User impact: Explicit action governs exactly one whole-group outcome; Cancel is not inferred from pane closure.
- **Renderer receives stale/unsupported projection or loses ownership** (recoverable)
  - Detection: Check target/version/monotonic revision and editable phase; host rotates viewGeneration on detach/rebind.
  - Response: Ignore foreign/regressing messages; preserve unsent local input and show read-only state on unsupported/owner change. Never auto-replay local actions into a new target.
  - User impact: No cross-chat answer or accidental terminal action; S003 supplies restart restoration later.
- **HTML/script-like agent strings or inaccessible theme state** (recoverable)
  - Detection: Text is assigned through DOM textContent; fixed native controls and icon paths, CSS tokens and nonce shell are verified under restrictive CSP and browser tests.
  - Response: Render literal text, never executable markup; no unsafe-eval/remote URL fallback. Preserve readable high-contrast focus/error boundaries.
  - User impact: Questions cannot inject actions; keyboard and theme users retain clear controls.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Required boolean No | Serialize false as an explicit valid answer; no initial Yes/No preselection. |
| All optional questions left unanswered | Explicit Submit creates one empty submitted group with derived omissions; no action occurs on tab/selection. |
| Temporarily out-of-range multiple selection or blank alternative while editing | Keep structurally valid partial drafts; final bounds and nonblank checks apply on Submit only. Reject/Cancel bypass answer completeness. |
| Switch between selection and alternative, or between tabs during a save | Retain local inactive buffers within the current view but serialize exactly one active answer mode; keep dirty sequences over late ack. Tab changes update activeQuestionId through an ordinary serialized patch using the latest local value of its question, never a new sc2 operation. |
| Single question, 32-question group, long labels, 32 options and near-256-KiB request | Single question has no redundant tab bar; group tablist scrolls horizontally. Render only the active question's controls, preserve labels/ordering, and do not synchronously revalidate the full request on each input. |
| Duplicate labels or option ids reused across different questions | DOM ids are host-generated and scoped by group/question/option indexes; values use exact contract ids. Duplicate display labels do not alias controls. |
| Terminal summary ready or blocked delivery | Say Outcome recorded / Waiting to send / Delivery blocked, as appropriate; only completed delivery can claim sent. In S002's memory demo no agent-send claim is made. |
| Panel close, chat switch or Escape inside a freeform field | No reject/cancel/submit implied; Enter inserts newline. Local memory lifetime is disclosed; no durable recovery claim. |

**Invariants to preserve**

- Consume S001's exact schema, canonicalization, memory CAS, unique historical resolution ids and immutable terminal/delivery semantics; no duplicate answer dialect. [[c1]]
- Existing versioned channel, render registry, native theme and nonce shell remain the integration seams; no unsafe-eval or new untrusted HTML rendering. [[c2]]
- Legacy selections, permission decisions and inert candidate handling remain separate; S002 cannot author a production question or dispatch a provider turn. [[c3]]

## 8. Test strategy

**Test framework:** `TypeScript node:test and node:assert/strict using the existing owned test coordinator and chat renderer/shell fake-DOM patterns. Reuse the installed local Chrome and browser fixture approach in vscode-plugin/src/chat/__tests__/history-menu-browser.live.test.ts for CSP, keyboard, theme and real UI latency; no Playwright dependency or cloud/live provider is required.`

**Test levels**

- **contract** — Prove sc3 matches the HLD dialect and consumes sc1/sc2 without schema divergence or cross-target authority.
  - Subjects: `Proposed vscode-plugin/src/chat/__tests__/qa-widget-protocol.test.ts`, `vscode-plugin/src/chat/__tests__/protocol.test.ts`, `vscode-plugin/src/chat/protocol-contract.ts`
  - Fixtures: `Closed positive/negative target/action/ack/projection schemas, explicit undefined convenience, unknown fields/version, malformed ids and revisions.`, `Host-bound component/envelope byte budgets including an exact-size valid sc1 request/outcome; no full-wrapper 256KiB truncation.`, `Every QaQuestion/QaOutcome variant and unsupported persisted view record refusal; no agent-provided command/grant fields.`, `Long Unicode and JSON-escaped scope metadata repeated in targets/records fits 32KiB action and 128KiB projection metadata allowances at simultaneous component limits. Issue-list aggregate >32KiB is refused; consumed metadata bounds count code points as sc2 does.`
- **unit** — Prove optimistic per-question state, serial CAS, truthful ack and terminal ordering under races and refusals.
  - Subjects: `Proposed vscode-plugin/src/chat/__tests__/qa-widget-controller.test.ts`, `Proposed vscode-plugin/src/chat/__tests__/qa-widget-renderer.test.ts`, `src/shared/__tests__/chat-qa-state.test.ts`
  - Fixtures: `Delayed memory-port promises, missing/duplicate ack, changed editId payload, receipt eviction and out-of-order state/ack; assert exact revisions and no lost overlay.`, `Type then tab switch then Submit before ack; IME input, multiple out-of-range draft, false, optional omissions, all 20 required/type/feedback combinations.`, `Reject/Cancel with invalid required answers and failed queued draft; wait/fence outstanding writes then one non-answer terminal. Same-resolution retry and historical id collision regressions.`, `Foreign session/request/hash/view, stale revisions, owner switch and terminal arrival while typing; every refusal snapshot remains unchanged.`
- **integration** — Prove the controller/renderer run in the real existing chat-shell path with memory injection and preserve unrelated chat behavior.
  - Subjects: `vscode-plugin/src/chat/__tests__/chat-panel.test.ts`, `vscode-plugin/src/chat/__tests__/render-registry.test.ts`, `vscode-plugin/src/chat/__tests__/chat-shell.test.ts`, `Proposed vscode-plugin/src/chat/__tests__/qa-widget-browser.test.ts`
  - Fixtures: `Explicit injected memory binding with trusted producer setup; production default has no binding and candidate events remain inert.`, `Exact nonce CSP shell: no unsafe-eval/new Function/runtime Ajv import or remote font/icon loads. Literal script/HTML-like prompts/options/answers do not execute.`, `Stable keyed DOM under host state updates; caret/selection/scroll and IME preserved; 32 tabs and 32 options, duplicates labels and question-local option ids.`, `Native keyboard roving tabs, focus to first invalid question, native radio/checkbox semantics, textarea newline, icon names/tooltips and immutable summaries.`, `Existing permission/selection/queued-chat dispatch spies receive zero calls from any QA action.`
- **smoke** — Qualify active-theme UX and import/build boundaries, with retained reproducible UI evidence.
  - Subjects: `Backend build and extension host/webview typechecks`, `Existing canonical extension bundle and browser dependency inspection`, `S002 generated UX/sequence companion verification`, `Recorded local browser performance/theme fixture`
  - Fixtures: `Dark, light and high-contrast views at narrow/wide widths; screenshot pending/saving/error/terminal states; source and rendered icon-only actions checked.`, `After warmup, >=100 actual keyboard/pointer edits and >=40 tab transitions; record reference CPU/RAM/OS/browser/VS Code versions and request shape. p95 input-to-paint<=100ms, tabs<=150ms. Use browser rAF/paint observations rather than synchronous fake-DOM wall clocks; no LLM time included.`, `Record memory mutation/ack p95<=500ms but explicitly defer filesystem durability/latency qualification to S003. Slow/failing injected port must not block input paint.`, `All required tests mapped and reported without skips; verify declared case names, not only internally consistent TAP counts. Retain source/log hashes and coordinator cleanup.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Single and grouped QA render all 20 requiredness/type/allowed-feedback configurations with no preselection.`, `Tabs preserve dirty and acknowledged answers, alternative/comment mode and active question through delayed ack; no input or tab action resolves.` |
| `ac2` | `Submit identifies/focuses missing required or invalid selection/alternative question while retaining every draft.`, `False and optional omissions validate; partial drafts persist before Submit; stale and storage failures never report success.` |
| `ac3` | `Typing immediately followed by Submit flushes the final group snapshot and creates exactly one immutable terminal response.`, `Double click, lost reply and out-of-order ack/state do not duplicate resolve or erase later edits; no provider dispatch occurs in S002.` |
| `ac4` | `Reject and Cancel create distinct non-answer outcomes despite unanswered or invalid required questions, with optional explicit feedback only.`, `Close/blur/Escape/detach never implicitly decline; terminal summaries are read-only and no approval/tool-grant side effects occur.` |
| `ac5` | `Actual browser keyboard navigation, labelled native controls, first-error focus, preserved IME/caret and icon tooltips/accessible names pass.`, `Native light/dark/high-contrast/narrow layouts and restrictive CSP execution pass; p95 input/tab measurements satisfy the HLD bounds with recorded hardware.` |

## 9. Migration

**State before:** s1.analyzeBundles[0] locates versioned protocol.ts, render-registry.ts source factory and nonce chat-panel shell with separate legacy selection/permission flows. The approved S001 BUILD and tests establish sc1/sc2/sc5, a memory reference and inert QA parser events; no production editable question widget exists.

**State after:** sc3 types and a private controller/renderer integrate into the existing shell behind explicit memory-binding injection for development/tests. Single/group editing, targeted ack/error reconciliation and immutable outcome summaries are demonstrated. Production authoring and candidate admission remain off; S003/S004 own durability and sending.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add sc3 types/host guards to the existing Envelope-v1 channel and introduce private controller/renderer source modules, consuming S001 contracts without modifying their semantics. — ↩ rollbackable
2. Register the QA projection renderer and targeted host handlers only when an explicit injected binding is present. Preserve current shell CSP, legacy selections, permission handlers and production constructors. — ↩ rollbackable _(needs: `Production QA authoring/admission remains disabled.`)_
3. Exercise the actual shell with the S001 memory binding, qualify all states, keyboard/themes/CSP and measured p95 performance; retain mocks alongside S002 LLD and exact evidence. — ↩ rollbackable
4. Hand over the injected QaStore and sc3 contracts to S003/S004. No persistent data backfill, native-provider registration, queue change or production toggle is performed in S002. — ↩ rollbackable

**Backward compat:** Envelope version stays 1 with additive QA message variants; ordinary existing messages and TurnEvent/persisted transcript meanings remain unchanged. New unsupported QA messages are inert/refused and never translated into legacy selection or permission actions. Browser widgets consume projections, not new durable transcript records. S002 creates no on-disk QA state; removing its optional binding restores the previous behavior without data migration.

## 10. Alternatives considered

### 10.1 a1: Targeted projection controller with existing inline renderer seam — **CHOSEN**

Extend the current versioned chat channel with sc3 and render one host-authoritative widget using an injected QaStore.

Reuse protocol.ts, renderRegistryWebviewSource and the nonce chat bootstrap discovered in s1. A private QA controller serializes sc2 mutations and projects sc3 snapshots/acks. Browser retains an optimistic editor overlay with at most one draft write in flight; host supplies validation and authority. Renderer runs as existing nonce JS with type-only shared imports, avoiding runtime Ajv in the webview. Memory fixtures demonstrate the full UX without enabling production candidate admission.

### 10.2 a2: Full immutable record replacement on every input

Use the same targeted sc3 wire while replacing the entire displayed record after each serialized host mutation.

Reuse the current inline shell and QaStore but reconstruct all widget controls from each returned projection. Host remains authoritative and required validation is unchanged; browser keeps a complete unsaved record snapshot between acks. Every edit still targets one question at sc2.

**Rejected because:** Preserves contracts, but full-record rendering adds avoidable focus and input-latency risk under ac1/ac5.

### 10.3 a3: Separately bundled widget mounted in the existing chat pane

Keep sc3 and QaStore but introduce a local browser module bundle for the widget instead of the current source-factory seam.

A separate local JS entry mounts an inline DOM widget in the same chat pane and exchanges exact sc3 messages with the host controller. It imports shared contracts as types only and uses native DOM, retaining nonce/local-resource CSP and no new dependencies. Renderer registry exposes a mount node rather than owning QA controls.

**Rejected because:** Can meet all constraints but adds a browser asset/runtime delivery seam where the existing nonce source factory is sufficient.

## 11. UX

- [UX mock](./ux-mock.html)

## 12. References

- **[[c1]]** `analyze-bundle` `s1.analyzeBundles[0]` — "Located QaStore, QaHostStore, QaRecord, QaMutation, QaRequestV1 and QaOutcome in src/shared/chat-qa.ts."
- **[[c2]]** `code` `vscode-plugin/src/chat/render-registry.ts`
- **[[c3]]** `code` `vscode-plugin/src/chat/protocol.ts`
- **[[c4]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S001/BUILD.md`
- **[[c5]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/HLD.md`
- **[[c6]]** `stakeholder` `Chat UX decision: icon-only action buttons; mocks saved alongside design document.`

## Citations

- **[[c1]]** `analyze-bundle` `s1.analyzeBundles[0]` — "Located QaStore, QaHostStore, QaRecord, QaMutation, QaRequestV1 and QaOutcome in src/shared/chat-qa.ts."
- **[[c2]]** `code` `vscode-plugin/src/chat/render-registry.ts`
- **[[c3]]** `code` `vscode-plugin/src/chat/protocol.ts`
- **[[c4]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S001/BUILD.md`
- **[[c5]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/HLD.md`
- **[[c6]]** `stakeholder` `Chat UX decision: icon-only action buttons; mocks saved alongside design document.`
