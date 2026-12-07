<!-- insrc:artifact PLAN-dd79c32976299859-s2 -->

# Plan: STORY-dd79c32976299859-s2

## Summary

**Epic:** `present-structured-q-chat`
**LLD run:** `wf-1796619021259-vfsfjq`
**LLD effective hash:** `9521208c7dee...`

Build the inline single-question and tabbed-group experience on S001's existing contracts, with immediate local editing and host-confirmed saves. Separate protocol and host sequencing from native controls, draft reconciliation and chat-shell wiring, then qualify real browser accessibility, themes, CSP and latency. Production question admission and agent delivery stay disabled until S003/S004 complete.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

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

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Define targeted Q&A widget protocol | M | — | — | unit: vscode-plugin/src/chat/__tests__/qa-widget-protocol.test.ts: targeted QA wire guards preserve sc3 and reject malformed actions; unit: vscode-plugin/src/chat/__tests__/qa-widget-protocol.test.ts: maximum QA components fit bounded envelopes without browser runtime validators | [[c1]] [[c2]] [[c3]] |
| 2 | **`t2`** Implement serialized host draft acknowledgements | M | — | `t1` | unit: vscode-plugin/src/chat/__tests__/qa-widget-controller.test.ts: serialized drafts acknowledge committed revisions and deduplicate identical edits; unit: vscode-plugin/src/chat/__tests__/qa-widget-controller.test.ts: foreign stale failed and conflicting draft mutations leave records unchanged | [[c1]] [[c3]] [[c4]] |
| 3 | **`t3`** Implement explicit group terminal resolution | M | — | `t2` | unit: vscode-plugin/src/chat/__tests__/qa-widget-controller.test.ts: explicit group outcomes preserve validation immutability and resolution identity; unit: vscode-plugin/src/chat/__tests__/qa-widget-controller.test.ts: reject and cancel bypass answer completeness without delivery or approval side effects | [[c1]] [[c3]] [[c4]] |
| 4 | **`t4`** Render native question controls and summaries | M | — | `t1`, `t3` | unit: vscode-plugin/src/chat/__tests__/qa-widget-renderer.test.ts: native QA controls cover all configurations and immutable terminal summaries; unit: vscode-plugin/src/chat/__tests__/qa-widget-renderer.test.ts: labelled tabs icon actions and escaped text preserve keyboard and theme semantics | [[c1]] [[c2]] [[c3]] [[c4]] |
| 5 | **`t5`** Reconcile optimistic edits and terminal intents | M | — | `t2`, `t3`, `t4` | unit: vscode-plugin/src/chat/__tests__/qa-widget-renderer.test.ts: dirty overlays survive delayed lost duplicate and foreign acknowledgements; unit: vscode-plugin/src/chat/__tests__/qa-widget-renderer.test.ts: submit flushes final edits while reject and cancel fence refused drafts; unit: vscode-plugin/src/chat/__tests__/qa-widget-renderer.test.ts: stable updates preserve composition caret navigation and explicit recovery | [[c1]] [[c3]] [[c4]] |
| 6 | **`t6`** Integrate the widget into the existing chat shell | M | — | `t5` | integration: vscode-plugin/src/chat/__tests__/qa-widget-integration.test.ts: injected memory QA runs through the existing targeted chat shell; integration: vscode-plugin/src/chat/__tests__/qa-widget-integration.test.ts: production defaults legacy decisions and chat switching remain unchanged | [[c1]] [[c2]] [[c3]] [[c5]] |
| 7 | **`t7`** Qualify browser behavior accessibility theme and CSP | M | — | `t6` | integration: vscode-plugin/src/chat/__tests__/qa-widget-browser.test.ts: real browser interactions preserve keyboard focus drafts and terminal outcomes; integration: vscode-plugin/src/chat/__tests__/qa-widget-browser.test.ts: native theme layouts and restrictive CSP preserve icon accessibility and inert text | [[c1]] [[c2]] [[c4]] [[c5]] |
| 8 | **`t8`** Measure UI latency and memory acknowledgements | M | — | `t7` | integration: vscode-plugin/src/chat/__tests__/qa-widget-performance.test.ts: trusted maximum size input and tab transitions meet recorded p95 budgets; integration: vscode-plugin/src/chat/__tests__/qa-widget-performance.test.ts: delayed memory acknowledgements remain truthful without blocking input paint | [[c1]] [[c4]] [[c5]] |
| 9 | **`t9`** Complete cross-story qualification and BUILD handoff | M | — | `t8` | smoke: S002 backend and extension build typecheck bundle and browser import boundaries pass; smoke: All S002 acceptance and affected S001 legacy regression cases pass without missing or skipped required coverage; smoke: S002 critical self-review and qualification evidence bind the exact source snapshot and approved upstream artifacts | [[c1]] [[c2]] [[c3]] [[c4]] [[c5]] |

### 2.1 TASK-dd79c32976299859-s2-t1 — Define targeted Q&A widget protocol

Implement sc3 wire types, closed host guards and additive Envelope-v1 message unions using S001 schemas/types. Keep runtime validators outside browser source.

**Acceptance checks:**
- QaViewTarget, QaClientAction, QaProjection, QaDraftAck and QaStateMessage preserve HLD sc3 fields and consume sc1/sc2/sc5 without a second answer dialect.
- Unknown fields/versions, unsafe target/revision/id values and oversized components are refused before store access; transport overhead does not reject valid maximum-size sc1 payloads.
- Browser imports contracts as types only; no Ajv runtime compilation, provider, daemon, storage or filesystem dependency enters the renderer.

### 2.2 TASK-dd79c32976299859-s2-t2 — Implement serialized host draft acknowledgements

Add the private injected-QaStore controller's trusted-target checks, serial per-record draft CAS, bounded edit receipt dedupe and truthful state/ack responses.

**Acceptance checks:**
- Only current complete repo/session/turn/request/hash/view targets reach sc2 mutation; stale/foreign actions and changed-payload editId retries cause no mutation.
- One serialized draft write commits before its matching ack; identical bounded-receipt retries return prior success, and receipt eviction cannot repeat an old revision.
- Typed refusal, storage exception and absent acknowledgement yield bounded error state without logging answer bodies or falsely claiming save; controller creates no canonical records or delivery operations.

### 2.3 TASK-dd79c32976299859-s2-t3 — Implement explicit group terminal resolution

Extend the controller to resolve submitted/rejected/cancelled outcomes against S001's immutable state port, preserving exact retry and error behavior.

**Acceptance checks:**
- Submit validates the final complete group at the acknowledged revision, preserves false/optional omissions, and reports question-scoped issues without changing failed records.
- Reject and Cancel accept incomplete/invalid answers because their outcomes contain no answers; successful store resolve remains required.
- Duplicate terminal intent/reply retries remain idempotent for the exact resolutionId/outcome; historical-id reuse, changed payload and stale/foreign ownership cannot overwrite a terminal.
- Host returns immutable terminal/delivery projection with truthful recorded/waiting/blocked status and never invokes provider, queue or permission/workflow approval operations.

### 2.4 TASK-dd79c32976299859-s2-t4 — Render native question controls and summaries

Implement the private QA renderer in the existing source-factory seam: single/group layout, all native controls, theme tokens, icon-only actions, keyboard navigation, first-error focus and immutable summaries.

**Acceptance checks:**
- All 20 requiredness/type/allowed-feedback configurations render without preselected answers; single question omits tabs and groups preserve question/option ordering.
- Native radio/checkbox/text controls, comment/exclusive alternative modes and optional terminal feedback follow sc1 without serializing inactive values.
- Labelled roving tabs, native keyboard semantics, textarea newlines, focus/error descriptions and icon accessible names/tooltips work; icons use fixed currentColor and VS Code theme tokens.
- Agent strings are escaped text, DOM ids are host-scoped, and terminal/preparing/blocked/non-owner summaries have no actionable edit controls.

### 2.5 TASK-dd79c32976299859-s2-t5 — Reconcile optimistic edits and terminal intents

Implement per-question dirty overlays, single in-flight draft, bounded coalescing, targeted ack/state reconciliation and stable DOM updates without caret or IME loss.

**Acceptance checks:**
- Input paints immediately; at most one immutable draft command is in flight and <=32 question edits are coalesced. Typing and tab changes never resolve.
- Matching acknowledgements clear only their captured local sequences; delayed/duplicate/foreign/regressing replies, receipt eviction and lost ack cannot erase newer edits or claim false Saved.
- Submit freezes and flushes the final visible snapshot before one resolve; Reject/Cancel fence queued unsent writes and settle in-flight ordering without requiring valid draft answers.
- Save/conflict failures retain text and expose explicit retry/reload; bounded identical retry, IME, caret/selection/scroll, alternative-mode buffers and view invalidation behave as approved.
- Closing, switching chat, blur, Escape and ordinary textarea Enter never imply rejection, cancellation, submission or a new provider turn.
- An in-flight draft validation refusal cannot trap Reject/Cancel behind Submit's completeness/save-flush rules; each non-answer action fences unsent drafts and resolves at the current revision after settling the in-flight result.

### 2.6 TASK-dd79c32976299859-s2-t6 — Integrate the widget into the existing chat shell

Wire targeted sc3 handlers and projections through protocol/render-registry/chat-panel with an explicit injected memory binding for tests/development. Keep production admission disabled.

**Acceptance checks:**
- Actual existing chat shell mounts/updates the QA projection through the approved nonce/source-factory path only with an explicit injected binding and trusted setup.
- Production constructors supply no QA binding/authoring/admission; inert candidate events alone never mount editable controls.
- Legacy selection, permission, transcript/session, queue and panel restore paths preserve existing behavior; QA actions have no runTurn/approval/tool-grant side effects.
- Stale view/session changes detach UI safely without silently replaying local actions into another target; memory-only save/outcome text makes no disk or agent-delivery claim.

### 2.7 TASK-dd79c32976299859-s2-t7 — Qualify browser behavior accessibility theme and CSP

Exercise the actual nonce chat shell with the memory controller in local Chrome; verify native interactions, theme/accessibility, maximum-size layout and no authority or CSP regression.

**Acceptance checks:**
- Required browser cases run without skips against actual shell/renderer/controller: keyboard tabs/radios/checkboxes, error focus, IME/caret preservation and immutable terminal states.
- Light/dark/high-contrast and narrow/wide views are legible with icon-only named actions; script-like text cannot execute, CSP stays restrictive and no external assets/runtime eval are introduced.
- Use the existing local Chrome fixture approach and actual shell/controller integration, run required browser cases without skips, retain native-theme screenshots and exact source/browser evidence.
- Full-size/narrow layouts, late state/ack, question-local DOM ids, retained error text, real keyboard/pointer activation and read-only terminal summaries behave as approved.

### 2.8 TASK-dd79c32976299859-s2-t8 — Measure UI latency and memory acknowledgements

Add reproducible trusted-input timing qualification over the proven browser fixture, with maximum-size data and slow/failing memory-store scenarios.

**Acceptance checks:**
- After warmup and at request bounds, >=100 trusted edits and >=40 tab transitions demonstrate p95 input-to-paint<=100ms and tab-switch<=150ms on recorded reference hardware/browser/VS Code versions.
- Memory mutation-to-ack p95<=500ms and slow/failing port input independence are measured; filesystem durability/storage latency and native-provider delivery remain explicitly unqualified.
- Retain at least the required raw timing samples, percentile calculation, warmup, request sizes, source hashes and reference CPU/RAM/OS/browser/VS Code version metadata. Missing browser or insufficient samples is a qualification failure rather than a passing skip.
- Measure actual keyboard/pointer input-to-paint and tab transitions through the real shell; do not substitute synchronous fake-DOM timing, LLM time or zero-delay mock acknowledgements for UI/port latency.

### 2.9 TASK-dd79c32976299859-s2-t9 — Complete cross-story qualification and BUILD handoff

Critically self-review the whole S002 implementation against approved LLD and completed S001; correct in-scope integration gaps and retain final build/test evidence.

**Acceptance checks:**
- Every S002 ac1–ac5 maps to substantive passing cases with no skipped/missing required coverage, including acknowledgement/terminal races, malformed targets and all configured question modes.
- Backend/extension typechecks, canonical build/bundle, CSP/import boundaries and affected S001/legacy chat regressions pass on a recorded stable source snapshot.
- S001 canonical limits, historical resolution uniqueness, immutable state and checkpoint/decoder behavior remain intact; production authoring/durability/queue/provider cutover stay out of S002.
- Self-review, generated companions and BUILD summary include complete Epic impact for s1, exact approved HLD/LLD/PLAN bindings, known test-runner limits and fixture/memory-only qualification boundaries.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| Proposed vscode-plugin/src/chat/__tests__/qa-widget-protocol.test.ts | `t1`, `t6`, `t9` |
| vscode-plugin/src/chat/__tests__/protocol.test.ts | `t1`, `t6`, `t9` |
| vscode-plugin/src/chat/protocol-contract.ts | `t1`, `t6`, `t9` |
| Proposed vscode-plugin/src/chat/__tests__/qa-widget-controller.test.ts | `t2`, `t3`, `t9` |
| Proposed vscode-plugin/src/chat/__tests__/qa-widget-renderer.test.ts | `t4`, `t5`, `t9` |
| src/shared/__tests__/chat-qa-state.test.ts | `t3`, `t9` |
| vscode-plugin/src/chat/__tests__/chat-panel.test.ts | `t6`, `t7`, `t9` |
| vscode-plugin/src/chat/__tests__/render-registry.test.ts | `t6`, `t7`, `t9` |
| vscode-plugin/src/chat/__tests__/chat-shell.test.ts | `t6`, `t7`, `t9` |
| Proposed vscode-plugin/src/chat/__tests__/qa-widget-browser.test.ts | `t6`, `t7`, `t9` |
| Backend build and extension host/webview typechecks | `t9` |
| Existing canonical extension bundle and browser dependency inspection | `t9` |
| S002 generated UX/sequence companion verification | `t4`, `t7`, `t9` |
| Recorded local browser performance/theme fixture | `t7`, `t8`, `t9` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S002/LLD.md#3-contract-details`
- **[[c2]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S002/LLD.md#4-data-model-changes`
- **[[c3]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S002/LLD.md#7-error-paths`
- **[[c4]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S002/LLD.md#8-test-strategy`
- **[[c5]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S002/LLD.md#9-migration`
