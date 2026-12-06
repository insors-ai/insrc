<!-- insrc:artifact PLAN-dd79c32976299859-s1 -->

# Plan: STORY-dd79c32976299859-s1

## Summary

**Epic:** `present-structured-q-chat`
**LLD run:** `wf-1796571474792-ct61wt`
**LLD effective hash:** `9521208c7dee...`

Build the shared question contract and safe decoder foundation before enabling the Q&A widget. Establish strict schema and semantic checks, a revisioned memory model, and provider-neutral parsing with reliable checkpoint restoration, then qualify legacy chat compatibility. Production authoring remains disabled until the later stories complete persistence and serial delivery.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: First story; no predecessor build.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Define closed Q&A schemas and shared types | M | — | — | unit: src/shared/__tests__/chat-qa-schema.test.ts: closed request answer and outcome variants enforce structural schema; unit: src/shared/__tests__/chat-qa-schema.test.ts: strict public types and JSON Schema share the same wire properties | [[c1]] [[c2]] |
| 2 | **`t2`** Validate Q&A semantics and canonical responses | M | — | `t1` | unit: src/shared/__tests__/chat-qa-validation.test.ts: request semantics reject ambiguous identities bounds and malformed Unicode; unit: src/shared/__tests__/chat-qa-validation.test.ts: group outcomes validate false alternatives comments and optional omissions; unit: src/shared/__tests__/chat-qa-validation.test.ts: canonical JSON preserves source text and produces deterministic ordering | [[c1]] [[c2]] [[c4]] |
| 3 | **`t3`** Implement the pure revisioned Q&A memory contract | M | — | `t2` | unit: src/shared/__tests__/chat-qa-state.test.ts: trusted admission activation and scoped draft CAS preserve ownership; unit: src/shared/__tests__/chat-qa-state.test.ts: immutable terminal retries and delivery transitions reject conflicting mutations; unit: src/shared/__tests__/chat-qa-state.test.ts: snapshots cannot mutate stored state and refusals leave revisions unchanged | [[c1]] [[c3]] [[c4]] |
| 4 | **`t4`** Build the bounded incremental assistant Q&A decoder | M | — | `t2` | unit: vscode-plugin/src/chat/__tests__/qa-envelope-decoder.test.ts: every chunk split and checkpoint restore produces equivalent request candidates; unit: vscode-plugin/src/chat/__tests__/qa-envelope-decoder.test.ts: quoted nested malformed and truncated envelopes remain nonactionable; unit: vscode-plugin/src/chat/__tests__/qa-envelope-decoder.test.ts: oversized bodies lines and replay bookkeeping stay bounded | [[c1]] [[c5]] [[c4]] |
| 5 | **`t5`** Route opt-in Q&A requests through all provider mappers | M | — | `t3`, `t4` | integration: vscode-plugin/src/chat/__tests__/qa-adapter.test.ts: Claude Codex and Vibe assistant fixtures share opt-in QA decoding; integration: vscode-plugin/src/chat/__tests__/qa-adapter.test.ts: item replay deduplicates candidates without suppressing independent prose; integration: vscode-plugin/src/chat/__tests__/qa-adapter.test.ts: authoring instructions remain opt-in and never reinterpret tool or permission output | [[c1]] [[c5]] [[c6]] [[c4]] |
| 6 | **`t6`** Preserve Q&A parser checkpoints through detach and replay | M | — | `t5` | integration: vscode-plugin/src/chat/__tests__/qa-adapter.test.ts: QA parser checkpoints stay paired with live resumed and observer cursors; integration: vscode-plugin/src/chat/__tests__/chat-panel.test.ts: optional QA checkpoint round trips preserve legacy session behavior | [[c1]] [[c5]] [[c4]] [[c7]] |
| 7 | **`t7`** Qualify S001 contracts and legacy chat compatibility | M | — | `t6` | integration: vscode-plugin/src/chat/__tests__/qa-adapter.test.ts: production default preserves legacy output selection and permission behavior; smoke: Backend build and extension typecheck pass for the complete S001 source snapshot; smoke: Extension bundle keeps pure QA contracts free of daemon storage and provider imports; smoke: Affected legacy chat and queue regression suites pass without skipped required cases | [[c1]] [[c2]] [[c3]] [[c4]] [[c5]] [[c6]] [[c7]] |

### 2.1 TASK-dd79c32976299859-s1-t1 — Define closed Q&A schemas and shared types

Add proposed src/shared/chat-qa-schema.ts and src/shared/chat-qa.ts schema/type facade. Define sc1/sc2/sc5 types, field/size constants and explicit closed oneOf variants with strict TypeBox-derived types; add structural validation/type parity fixtures. Do not ship a placeholder semantic validator.

**Acceptance checks:**
- All request/answer/outcome variants and required fields match approved sc1; unknown properties/versions/discriminants are rejected structurally.
- Public optional fields compile under strict/exactOptionalPropertyTypes; exported JSON Schema and type inference share fragment sources.
- Contract family has no vscode/daemon/storage/LLM/filesystem imports or production authoring enablement.

### 2.2 TASK-dd79c32976299859-s1-t2 — Validate Q&A semantics and canonical responses

Implement proposed src/shared/chat-qa-validation.ts and complete QaRequestV1/QaOutcome runtime validator namespaces/canonicalization. Enforce identities, selection bounds, feedback modes, requiredness, UTF-8/code-point bounds and Unicode well-formedness; normalize response ordering/derived omissions without losing source text.

**Acceptance checks:**
- Duplicate identities, illegal feedback/cardinality, malformed Unicode and exact per-field/aggregate byte-bound violations produce typed diagnostics.
- Submitted false is valid, required omissions fail, optional omissions are derived and malformed optional values are not silently discarded.
- Alternative/comment/text modes validate against their immutable question; rejection/cancellation never fabricate answers.
- Canonical request JSON is deterministic, preserves array/text order and supports host hashing without importing Node crypto.

### 2.3 TASK-dd79c32976299859-s1-t3 — Implement the pure revisioned Q&A memory contract

Implement proposed src/shared/chat-qa-state.ts pure transitions and QaHostStore.memory with injected trusted context, defensive copies, scoped single unresolved request, revision checks, immutable outcomes and constrained delivery vocabulary. No disk persistence, queue dispatch or provider calls.

**Acceptance checks:**
- Admission/activation enforce scoped identity, trusted successful producer proof and verified exit; one unresolved group per session is preserved.
- Drafts allow incomplete structurally valid edits; wrong owner/view/revision and invalid transitions leave records unchanged.
- Resolve stores one immutable outcome plus ready intent; identical resolutionId/payload retry is idempotent even with old revision and conflicts are rejected.
- Returned values cannot alias internal state; delivery transitions cannot change resolution/attempt authority or regress completed state.

### 2.4 TASK-dd79c32976299859-s1-t4 — Build the bounded incremental assistant Q&A decoder

Implement proposed vscode-plugin/src/chat/qa-envelope-decoder.ts with exact top-level grammar, ordinary-fence tracking, bounded UTF-8 buffering/diagnostics, EOF handling, checkpoint validation and replay identity. Use shared validation but emit nonactionable candidates only.

**Acceptance checks:**
- All possible chunk boundaries produce equivalent candidates/plain text/checkpoints, including CRLF and Unicode boundaries.
- Nested/quoted/list/incorrect delimiter examples remain text; malformed, truncated and oversized envelopes never become candidates or legacy actions.
- Retained decoder state is bounded after every chunk, including arbitrarily long lines and rejected body discard.
- Wrong turn/generation/offset checkpoints refuse QA replay safely; same-source replay is idempotent without text-only duplicate suppression.
- Replay/source fingerprint bookkeeping is bounded for the one-question-group-per-producing-turn contract; a second different group is diagnosed rather than retained as unbounded pending candidates.

### 2.5 TASK-dd79c32976299859-s1-t5 — Route opt-in Q&A requests through all provider mappers

Extend vscode-plugin/src/chat/cli-adapter.ts and vscode-plugin/src/chat/stream-events.ts with opt-in candidate/diagnostic normalization, provider source-item correlation and fixed authoring capability instructions. Keep all production callers disabled and existing provider invocation/permission behavior unchanged.

**Acceptance checks:**
- Claude blocks, Codex deltas/completed items and Vibe assistant blocks use shared opt-in decoding; tool output and permission events cannot create Q&A requests.
- Delta plus completed-item replay emits one candidate by item/source identity while independent identical prose is retained.
- Instructions carry a valid small example and trailing structural schema reference, with explicit one-group/end-turn behavior.
- Production callers remain disabled; no native process invocation flag, tool scope, OAuth/session authentication or active UI behavior changes.

### 2.6 TASK-dd79c32976299859-s1-t6 — Preserve Q&A parser checkpoints through detach and replay

Thread optional bounded parser checkpoint state through live/read/resume/progress APIs in vscode-plugin/src/chat/cli-adapter.ts, existing optional observer state in vscode-plugin/src/chat/session-store.ts, and checkpoint copies in vscode-plugin/src/chat/chat-panel.ts. This is transport state only, not production Q&A draft storage.

**Acceptance checks:**
- Every checkpoint is saved/restored with its matching turn/generation/source offset; splits of opening delimiter/body/closing line resume equivalently.
- Unknown/foreign/corrupt checkpoint fails Q&A decoding safely without silent rewind or duplicate candidate.
- Missing QA checkpoint preserves all old session/selection decoder behavior; source item correlation survives observer detach/reattach.
- No editable Q&A head state, disk mutation contract, queue admission rule or provider continuation is added.

### 2.7 TASK-dd79c32976299859-s1-t7 — Qualify S001 contracts and legacy chat compatibility

Complete cross-provider fixture, strict type/bundle and existing chat regression qualification; self-review the complete S001 change, retain exact source/test evidence and prepare the final BUILD handoff. Correct any S001 integration gaps within this tracked story.

**Acceptance checks:**
- Every S001 acceptance criterion has passing mapped schema/semantic/state/decoder/provider-fixture coverage, with no skipped/missing required cases.
- Backend and extension typechecks/build import boundaries pass and affected legacy selection/plain-output/permission/checkpoint regressions remain unchanged.
- Production QA remains disabled: no widget, persistent QA heads, queue cutover, provider continuation or native-session support claim is introduced.
- Self-review and BUILD evidence distinguish fixture-proven behavior from S004 native qualification, and preserve current approved LLD/HLD references.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| src/shared/__tests__/chat-qa-schema.test.ts | `t1`, `t7` |
| src/shared/__tests__/chat-qa-validation.test.ts | `t2`, `t7` |
| Public QaRequestV1/QaAnswer/QaOutcome/sc2/sc5 strict type fixtures | `t1`, `t2`, `t3` |
| src/shared/__tests__/chat-qa-state.test.ts | `t3`, `t7` |
| Defensive-copy, stale ownership/revision and allowed delivery-transition cases | `t3` |
| vscode-plugin/src/chat/__tests__/qa-envelope-decoder.test.ts | `t4`, `t7` |
| vscode-plugin/src/chat/__tests__/cli-adapter.test.ts | `t5`, `t6`, `t7` |
| vscode-plugin/src/chat/__tests__/cli-adapter-correlation.test.ts | `t5`, `t7` |
| vscode-plugin/src/chat/__tests__/qa-adapter.test.ts | `t5`, `t6`, `t7` |
| vscode-plugin/src/chat/__tests__/chat-panel.test.ts | `t6`, `t7` |
| Backend build and extension TypeScript noEmit checks | `t7` |
| Extension bundle import boundary inspection | `t7` |
| Existing legacy selection/plain assistant/permission/queue regression suites | `t7` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S001/LLD.md#3-contract-details`
- **[[c2]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S001/LLD.md#4-data-model-changes`
- **[[c3]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S001/LLD.md#6-interaction-with-shared-contracts`
- **[[c4]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S001/LLD.md#7-error-paths`
- **[[c5]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S001/LLD.md#4-data-model-changes`
- **[[c6]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S001/LLD.md#8-test-strategy`
- **[[c7]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S001/LLD.md#9-migration`
