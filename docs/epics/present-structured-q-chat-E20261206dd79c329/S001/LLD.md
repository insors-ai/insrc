<!-- insrc:artifact LLD-dd79c32976299859-s1 -->

# LLD: STORY-dd79c32976299859-s1 — Let agents present clearly defined questions

## Summary

**Epic:** `present-structured-q-chat`
**HLD base run:** `wf-1796571249933-9yx9h5`
**HLD effective hash:** `9521208c7dee...`
**Tracker:** [insors-ai/insrc#543](https://github.com/insors-ai/insrc/issues/543)

Establish one precise question-and-answer contract that every later Q&A component uses. This story validates agent requests and answers, recognizes bounded question envelopes across chat providers, and supplies a testable state contract without enabling the unfinished production widget.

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
11. [References](#11-references)

## 1. Epic impact analysis

**Does not apply**: First story of this epic; no built predecessor.

## 2. HLD context

> See **HLD-dd79c32976299859** § 2. Framework summary

**Rollout phase:** Phase A — question contracts
**Owns:** `sc1` (Versioned Q&A request and response vocabulary), `sc2` (Revisioned request aggregate and conditional mutation port), `sc5` (Delivery intent and session queue barrier)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s2`: Inline renderer, tab navigation, controls, requiredness/error/focus behavior, explicit group resolution and immutable summary; draft edit/ack reconciliation against the memory port. Its UI implementation and DOM helpers remain private. Production authoring remains gated pending durable storage and serial delivery. — owns `sc3`
- `s3`: File-backed conditional mutations, session head merging under lock, normal restore/rehydration, reference projections, stale-window conflicts, preserved unknown-version data and older-writer refusal. No CLI dispatch is implemented here. — owns `sc4`
- `s4`: Queue barrier, unique internal outcome continuation, reconciliation and process/delivery proofs, native-provider qualification, final authoring enablement and end-to-end compatibility. It preserves existing queue concurrency scope, tool-permission authority and workflow approval gates.

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `QaRequestV1`

```typescript
export type QaRequestV1 = { version: 1; id: string; title: string; description?: string | undefined; questions: readonly QaQuestion[] };
export declare const QaRequestV1: { readonly schema: Readonly<Record<string, unknown>>; validate(input: unknown): { ok: true; value: QaRequestV1 } | { ok: false; issues: readonly QaValidationIssue[] }; canonical(request: QaRequestV1): string };
```

**Parameters:**
- `untrustedRequest: unknown` — Decoded JSON from the new assistant envelope or restored snapshot; schema and semantic validation are mandatory.

**Returns:** `Validated QaRequestV1 or readonly QaValidationIssue[]` — Only structurally closed and semantically valid requests reach candidate events. Canonical JSON is available for host hashing; it is not a grant or a persisted request.

**Errors:**
- `invalid-shape` when Unknown version/property, invalid discriminant/type or missing explicit required/feedback settings.
- `invalid-configuration` when Duplicate question/option id, inconsistent selection bounds, invalid feedback/type combination or malformed Unicode.
- `size-limit` when Any field/aggregate UTF-8 bound exceeded.

**Preconditions:**
- Read a bounded complete top-level insrc:qa envelope; never trust TypeScript casts on parsed JSON.

**Postconditions:**
- Question/option order and original labels/text retained; no default answer synthesized.
- Wire schema is the source of truth; TypeBox-derived types and exported JSON Schema are consistent.

### 3.2 `QaOutcome`

```typescript
export type QaOutcome = { kind: 'submitted'; answers: readonly QaAnswer[]; omittedQuestionIds: readonly string[] } | { kind: 'rejected' | 'cancelled'; feedback?: string | undefined };
export declare const QaOutcome: { validate(request: QaRequestV1, input: unknown): { ok: true; value: QaOutcome } | { ok: false; issues: readonly QaValidationIssue[] } };
```

**Parameters:**
- `request: QaRequestV1` — Saved immutable definition governs answer validation.
- `outcome: unknown` — Untrusted user outcome; requiredness is applied only to submitted groups.

**Returns:** `Validated QaOutcome or readonly QaValidationIssue[]` — A complete group response, or distinct rejection/cancellation with no answers; host derives optional omissions and canonical option ordering.

**Errors:**
- `invalid-answer` when Unknown/duplicate answer id, wrong answer variant, unknown/duplicate option, invalid cardinality, blank required text/alternative or forbidden comment.
- `missing-required` when Required question lacks a valid selected-mode answer on Submit.
- `size-limit` when Answer/comment/response aggregate bound exceeded.

**Preconditions:**
- Question request passed validation and has the expected immutable identity/hash.

**Postconditions:**
- Boolean false is valid; optional unanswered questions are omitted; Reject/Cancel bypass answer completeness but never fabricate answers.
- Alternative feedback is exclusive with a selected answer; comment mode permits only optional accompanying text.

### 3.3 `QaHostStore`

```typescript
export interface QaHostStore extends QaStore { commitHost(command: QaHostMutation): Promise<QaMutationResult> }
export interface QaMemoryContext { identity: QaIdentity; currentViewGeneration(): number; owns(token: string): boolean; verifiesProducer(proof: QaProducerProof): boolean }
export declare const QaHostStore: { memory(context: QaMemoryContext): QaHostStore };
```

**Parameters:**
- `command: QaHostMutation | QaMutation` — Existing HLD admission/activation/delivery or draft/terminal mutation vocabulary; host-only operations use a separate port.

**Returns:** `Promise<QaMutationResult>` — S001 memory binding returns a copied canonical record/ack on success or typed rejection with current state on conflict; no disk/provider calls.

**Errors:**
- `stale` when Expected revision differs or conflicting terminal resolution already exists.
- `not-owner` when Scope, current view generation or host ownership context mismatch.
- `invalid` when Invalid request/draft/outcome or disallowed lifecycle/delivery transition.
- `unsupported` when Unknown record version/state cannot be interpreted safely.

**Preconditions:**
- Memory binding constructed with trusted current session/view/owner context; an arbitrary ownershipToken string alone grants nothing.
- All submitted data are cloned/validated; identities and resolution ids are bounded nonempty strings.

**Postconditions:**
- Success increments revision exactly once; failures do not mutate any record.
- Returned snapshots cannot be mutated to change stored state. Terminal responses stay immutable; identical resolutionId with identical payload is idempotent; conflict is rejected.

### 3.4 `emitAssistantText`

```typescript
emitAssistantText(turnId: string, raw: string, state: TurnState): TurnEvent[]
```

**Parameters:**
- `turnId: string` — Host-assigned producing turn id, never taken from the agent request.
- `raw: string` — Assistant text chunks from Claude/Codex/Vibe normalized mappings.
- `state: TurnState` — Existing legacy selection state plus optional bounded Q&A decoder checkpoint and explicit opt-in mode.

**Returns:** `TurnEvent[]` — Existing assistant/selection output plus validated nonactionable qa-request-candidate and bounded qa-diagnostic events when QA decoding is explicitly enabled.

**Errors:**
- `qa-diagnostic` when Malformed/oversize/truncated/nonconforming envelope, duplicate request or unsupported version; no actionable request created.

**Preconditions:**
- Only assistant text paths call the QA decoder, never tool result/permission/grant paths.
- Production callers leave Q&A mode disabled throughout S001; tests explicitly opt in.

**Postconditions:**
- Disabled path is byte/event compatible with legacy behavior. Candidate events confer no activation authority.
- Decoder checkpoints round-trip across live/resume/observer paths; process exit and terminal-success evidence are supplied later by the host, not inferred by this parser.

## 4. Data model changes

### 4.1 `QaRequestV1 / QaQuestion / QaOption` — new

Proposed source: src/shared/chat-qa.ts as the public facade, src/shared/chat-qa-schema.ts for authoritative closed TypeBox schema fragments and JSON Schema export, and src/shared/chat-qa-validation.ts for bounded semantic rules. These are new paths, not discovered existing modules. Do not import provider/daemon/DB/vscode or filesystem code. Compile the installed Ajv validator once per schema at module initialization; no LLM or network dependency. Explicit oneOf compositions use the same fragment objects whose Static types form the public union; no independent duplicate field catalog.
Request properties: version literal1; id ASCII identifier; title nonempty label; optional description; ordered questions1..32. Every question has id/title/prompt/required. Boolean: type boolean and feedback enum none/comment/alternative, with fixed explicit Yes/No controls. Single: type single, options1..32, feedback. Multiple: type multiple, options1..32, integer minSelections/maxSelections, feedback;0<=min<=max<=option count, and required implies min>=1. Text: type text only; no options, selection bounds or feedback. Choice options each have id/label and optional description. All objects closed; question ids unique within request and option ids unique within question. Identifiers match ^[A-Za-z][A-Za-z0-9_-]{0,63}$. Titles/labels<=256 Unicode code points and nonblank. Question prompt and all description fields<=8KiB UTF-8 each; total canonical request<=256KiB. Reject unpaired surrogates and nonfinite numbers, rather than silently replacing them. Validation preserves original text; Unicode normalization/trimming is not applied to saved content.
Canonicalization sorts object keys, preserves question/option order and text exactly, and produces deterministic JSON. A host adapter computes SHA-256 of that canonical representation as requestHash; pure shared code does not import Node crypto. Limits are exported constants and covered at exact boundaries.
Example request JSON: {"version":1,"id":"rollout","title":"Choose rollout","questions":[{"id":"strategy","title":"Strategy","prompt":"Which rollout?","required":true,"type":"single","options":[{"id":"pilot","label":"Pilot first"},{"id":"all","label":"Everyone"}],"feedback":"comment"},{"id":"notes","title":"Notes","prompt":"Any constraints?","required":false,"type":"text"}]}.

**Call sites:**
- `vscode-plugin/src/chat/cli-adapter.ts`
- `vscode-plugin/src/chat/stream-events.ts`

### 4.2 `QaAnswer / QaOutcome / QaResponseV1` — new

Retain sc1's discriminator/value shapes verbatim: boolean value (including false), single optionId, multiple optionIds, text or alternative text; optional comment only in comment mode. Alternative values require feedback alternative and nonblank text, cannot carry comment or selected values. Text/alternative/comment/terminal rejection feedback each<=16KiB UTF-8; entire response<=256KiB. Enforce answer type against its question, distinct known ids and declared multiple bounds. A provided malformed optional answer is an error, not silently omitted. No answer or a wholly empty optional text/comment is treated as unanswered; required whitespace-only text is invalid. Multiple empty selection is unanswered, so required multiple needs min>=1; users can select an explicit None option if the agent supplied one.
Host derives omittedQuestionIds for unanswered optional questions; rejects omitted required questions or forged omission lists. Normalize answer ordering to request order and multiple option ids to option order, retaining the original request snapshot and labels downstream. Rejected/cancelled wire shapes prohibit answers/omission fields and do not check requiredness. Response adds version1, resolutionId, scoped requestId and requestHash; provider/session targeting remains host metadata and cannot come from the agent.

**Call sites:**
- `vscode-plugin/src/chat/stream-events.ts`
- `vscode-plugin/src/chat/session-store.ts`

### 4.3 `QaRecord / QaMutation / QaHostMutation / QaDelivery` — new

Implement pure validation/transitions and a copied-memory QaHostStore binding in proposed src/shared/chat-qa-state.ts. Preserve HLD sc2/sc5 fields. No production persistence, disk lock, SQLite row, renderer or process launch. The binding's injected trusted context checks repo/session/turn/hash and current owner/view generation; model-supplied identity is insufficient.
Admission creates preparing revision0 from a validated candidate and host-assigned scope. Exact same identity/hash/request returns current state; conflict/second unresolved group does not replace it. Activation requires successful observed terminal and verified producing-process exit from trusted host proof, then preparing->pending revision+1. Draft mutations require pending phase and exact revision, validate structural partial answers and known active tab, then increment revision. Incomplete drafts are allowed; requiredness/cardinality completeness is enforced only at terminal Submit. Client-mutation validation never enforces full required answers while typing.
Resolve requires pending phase, matching revision and fresh bounded resolutionId; atomic memory transition stores immutable response+delivery ready and phase resolved with revision+1. Idempotent repeat with the same resolutionId/payload returns existing record even if the submitted expected revision is old; changed payload or a different id conflicts. Drafts never change after resolution. Ready->launch-intent->running->completed is allowed for the same resolution/attempt; blocked delivery preserves the terminal response. Wrong session, stale token, changing resolution, regressions and completed->ready are refused. Explicit delivery retry/cancel authority is S004; no API here creates an automatic retry. Return defensive snapshots so arrays cannot alias memory state.
Relationship model: session owns0..N historical records with<=1 unresolved; each record owns1 request,1..32 questions,0..1 draft answer/question and0..1 terminal; terminal owns1 delivery intent. No persistent schema is introduced in this story; HLD relationship table remains authoritative. Trusted producer verification is supplied by QaMemoryContext.verifiesProducer, which checks native-session/turn identity, successful terminal observation and exit proof; setting the two proof booleans true in a forged command is insufficient. Type/value namespaces QaRequestV1 and QaOutcome expose their runtime validators beside the inferred types; QaHostStore.memory exposes the reference factory without changing HLD wire fields.

**Call sites:**
- `vscode-plugin/src/chat/session-store.ts`
- `vscode-plugin/src/chat/chat-queue-worker.ts`

### 4.4 `Q&A decoder checkpoint and candidate TurnEvent` — field-add

Proposed private source: vscode-plugin/src/chat/qa-envelope-decoder.ts. Add optional QA checkpoint/mode fields to the current decoder state transport in vscode-plugin/src/chat/cli-adapter.ts and the optional observer checkpoint in vscode-plugin/src/chat/session-store.ts; thread them through run, read/resume, progress notifications and copies in vscode-plugin/src/chat/chat-panel.ts. This carries bounded parser state only, never user draft or delivery state.
Grammar: opening line exactly three backticks followed by insrc:qa, at column0 outside all other Markdown fences/blockquote/list nesting, followed by LF or CRLF. Closing line exactly three backticks at column0. Other fence lengths and info suffixes are ordinary prose. Track ordinary backtick/tilde fence kind/length plus partial line and candidate body; nested examples are not actionable. A closing delimiter may complete only at end-of-line or terminal EOF. Accumulate<=256KiB body plus bounded delimiter carry; reject oversize immediately, emit one size diagnostic, discard until matching close, then resume normal text. At terminal EOF flush plain partial text; incomplete candidate emits one truncated diagnostic, retains a bounded preview only and creates no request.
Checkpoint contains version1, lexical mode, ordinary-fence kind/length, partial line, bounded body, UTF-8 byte counts and emitted request fingerprints for this turn. Untrusted checkpoints are validated before use; absent means fresh decoder; unsupported/corrupt checkpoint gives a nonactionable diagnostic and no silent rewind/resubmit. Every possible chunk boundary, CRLF split, Unicode boundary and reopen/replay is tested. Track streaming source coordinates before parser transforms and persist checkpoint only with the matching output cursor; a checkpoint cannot be paired with another turn/generation/offset.
Feed raw assistant segments through the opt-in QA decoder before the unchanged legacy selection parser. Candidate JSON contents never reach the legacy parser. Plain text output passes through that parser exactly as before, preserving assistant/selection event order. Unknown/malformed QA is returned as bounded visible diagnostic/prose without scanning its rejected body for legacy actions. Dedupe streaming deltas vs full-message snapshots by provider assistant-item identity/source position; never suppress two independent identical prose messages by text equality. Vibe assistant blocks use the same common path; tool outputs never do.
New candidate event carries host turnId, agent request id, validated request and canonical representation; no editable widget is opened in S001. Final admission/activation belongs to host integration later.

**Call sites:**
- `vscode-plugin/src/chat/cli-adapter.ts`
- `vscode-plugin/src/chat/stream-events.ts`
- `vscode-plugin/src/chat/session-store.ts`
- `vscode-plugin/src/chat/chat-panel.ts`

### 4.5 `Provider-neutral authoring capability` — field-add

Add an opt-in contract describing schema version, supported question types, explicit no-action-on-selection behavior and the exact envelope to the chat run request/config surface in vscode-plugin/src/chat/cli-adapter.ts. A private instruction builder emits the fixed schema and a small valid example; instructions end with the structural schema reference. The agent must emit at most one group then end its turn; only user Submit/Reject/Cancel yields an answer. Defaults are disabled; an external CLI not launched with this capability receives no changed prompt. Provider credentials, flags and tool surfaces are unchanged.
Tests exercise explicit opt-in directly; production callers remain disabled until S004 capability negotiation/cutover. No settings command/manifest UI, MCP tool, new daemon registration or live widget is added by S001. S004 validates real prompt transport for native providers; S001 tests instruction payload shape without claiming native authority or delivery.

**Call sites:**
- `vscode-plugin/src/chat/cli-adapter.ts`
- `vscode-plugin/src/extension.ts`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc1` | implements | Own fixed closed request/answer/outcome schema, exact bounds, semantic validators and public type derivation; later stories consume without redefining meanings. |
| `sc2` | implements | Own canonical state/mutation interfaces and pure transition/memory reference behavior. Storage, view generations and current owner context are ports; physical file binding is S003 and runtime lease provisioning is S004. |
| `sc5` | implements | Own delivery/barrier vocabulary and allowed transition semantics. No provider call or queue dispatch exists in S001; S004 supplies external evidence/dispatch. |

## 7. Error paths

**Error cases**

- **Malformed JSON, unsupported version or unknown fields** (recoverable)
  - Detection: Bounded JSON parse and closed structural schema reject syntax/version/property mismatches before semantic admission.
  - Response: Emit typed bounded QA diagnostic, zero candidate/actionable request; continue processing later normal text.
  - User impact: Agent receives no fabricated user response; useful error can be surfaced by later host integration.
- **Duplicate question/option identity or inconsistent answer rules** (recoverable)
  - Detection: Semantic validator tracks ids within their declared scope and compares multiple bounds/feedback type to question variant.
  - Response: Reject the entire request; never silently merge or relabel ambiguous questions.
  - User impact: Existing pending request is untouched; agent can issue a corrected request.
- **Oversize body, extremely long delimiter line or malformed Unicode** (recoverable)
  - Detection: Incremental UTF-8 counters and bounded lexical state refuse payload before unbounded buffer growth; scalar validation detects unpaired surrogates.
  - Response: One size/encoding diagnostic; discard rejected envelope content until its matching delimiter, preserve subsequent safe text, zero candidate.
  - User impact: Invalid prompt is nonactionable; no freeze or hidden partial form.
- **Terminal stream ends inside candidate or checkpoint belongs to another cursor** (recoverable)
  - Detection: EOF lexical state or turn/generation/offset/checkpoint validation identifies incomplete/foreign parser state.
  - Response: Do not admit request or rewind output silently; emit truncation/checkpoint diagnostic with bounded preview.
  - User impact: User cannot accidentally answer an incomplete or replayed request.
- **Submitted outcome lacks required valid answers** (recoverable)
  - Detection: Validator compares each final answer mode/value/cardinality with the saved request and derives required omissions.
  - Response: Return question-scoped validation issues; memory state/revision remain unchanged.
  - User impact: Draft remains available; later widget can focus the offending question.
- **Forged target, stale revision or conflicting resolution** (recoverable)
  - Detection: Memory binding compares complete scope/view/current owner context and record revision, and checks terminal resolutionId plus canonical outcome equality.
  - Response: Typed not-owner/stale/invalid result; zero mutation. Same-id same-payload retry returns existing success.
  - User impact: Another question/session or terminal response cannot be overwritten.
- **Unverified producer end or delivery ownership** (recoverable)
  - Detection: Activation proof lacks successful terminal/verified process exit or internal delivery mutation lacks current trusted ownership context.
  - Response: Keep candidate preparing/blocked and refuse delivery transition; no process or grant is created.
  - User impact: Later host shows a diagnostic rather than offering unsafe continuation.
- **Unexpected developer defect or validator initialization failure** (terminal)
  - Detection: Schema compilation/boot validation fails or internal transition code throws outside expected typed input refusal.
  - Response: Fail the optional QA capability closed and report a sanitized diagnostic; do not mask the exception as successful admission. Legacy disabled mode stays usable.
  - User impact: Q&A unavailable with clear failure; unrelated chat behavior remains intact.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Boolean false, including a required Yes/No question | Valid explicit answer, not mistaken for missing. |
| Every question is optional and user explicitly submits no answers | Valid submitted empty answers with all optional ids derived as omitted; selection/tab changes alone never create that response. |
| Optional multiple question with no choices selected | Unanswered/omitted; an explicit agent-provided None option is a normal selected option. |
| Partial freeform or temporarily out-of-range multi draft while editing | Structurally valid draft may persist; final group completeness/cardinality enforced only on Submit. |
| Two questions share the same option id | Valid because option uniqueness is per question; question ids remain unique across the group. |
| CRLF, emoji and delimiters split across all possible chunk boundaries | Same visible text, canonical request and candidate identity as one-shot input. |
| Nested fenced example or blockquoted insrc:qa; legacy insrc:select without QA opt-in | Example stays text; legacy path remains exactly compatible and no new QA event is emitted. |
| Same provider assistant item represented first by deltas then by a completed snapshot | Correlate item identity/source position to emit a candidate once, without removing independent duplicate ordinary messages. |
| Identical terminal mutation repeated after success with an older expectedRevision | If resolutionId and canonical outcome match the stored terminal, return prior success without revision increment or second ready intent. |

**Invariants to preserve**

- The disabled QA path preserves existing assistant delta, selection-request and legacy malformed-marker behavior byte/event-for-byte. [[c1]]
- All four inspected emitAssistantText callsites normalize through the same opt-in parser; tool results and permission decisions are separate events. [[c1]]
- Decoder checkpoint remains paired with its cursor through live/resume/observer paths; no production user draft or durable outcome is stored by S001. [[c2]]
- New contracts add no direct cloud path, tool grants, artifact approval or overlapping provider dispatch; S001 has no dispatch implementation. [[c3]]

## 8. Test strategy

**Test framework:** `Existing TypeScript node:test with node:assert/strict and the owned npm test coordinator; *.test.ts naming matches the whole-chat HLD analyzer conventions. Strict compiler fixtures run under the repository/extension NodeNext configuration. No LLM calls in these tests.`

**Test levels**

- **contract** — Prove closed schema/type and semantic acceptance for every public variant and exact bound; compile public static types and reject fields/types not in the wire dialect.
  - Subjects: `src/shared/__tests__/chat-qa-schema.test.ts`, `src/shared/__tests__/chat-qa-validation.test.ts`, `Public QaRequestV1/QaAnswer/QaOutcome/sc2/sc5 strict type fixtures`
  - Fixtures: `Positive single/group boolean/radio/checkbox/text requests with all feedback modes.`, `Negative matrices for every missing/extra field, version, discriminator, duplicate id, cardinality and UTF-8 boundary.`, `One full mixed group with false, optional omissions and explicit alternatives; same semantic fixture checked through schema/validation/canonicalization.`
- **unit** — Prove deterministic state/memory CAS, source proof, immutable resolution, same-id idempotency and rejection with no mutation.
  - Subjects: `src/shared/__tests__/chat-qa-state.test.ts`, `Defensive-copy, stale ownership/revision and allowed delivery-transition cases`
  - Fixtures: `Two simulated views and owners, delayed conflicting draft operations and repeated terminal commands.`, `Before/after deep snapshots of records for every refusal.`, `Valid producer proof vs terminal-with-live-process and foreign/corrupt proof.`
- **unit** — Prove bounded incremental lexical decoding and safe failure without turning quoted/examples/tool data into requests.
  - Subjects: `vscode-plugin/src/chat/__tests__/qa-envelope-decoder.test.ts`
  - Fixtures: `Every split point plus randomized partitions of complete/CRLF/Unicode envelopes.`, `Nested/backtick/tilde/blockquote/list/incorrect-close examples.`, `Oversize/open-ended body and long ordinary-line fixtures; assert bounded retained bytes after each chunk.`, `Checkpoint snapshot/restore at every chunk boundary and wrong-turn/generation/offset negatives.`
- **integration** — Prove all provider mapper routes and live/resume checkpoint plumbing against recorded/fake streams, without spawning a live provider.
  - Subjects: `vscode-plugin/src/chat/__tests__/cli-adapter.test.ts`, `vscode-plugin/src/chat/__tests__/cli-adapter-correlation.test.ts`, `vscode-plugin/src/chat/__tests__/qa-adapter.test.ts`, `vscode-plugin/src/chat/__tests__/chat-panel.test.ts`
  - Fixtures: `Claude content blocks, Codex deltas/completed snapshots and Vibe assistant blocks.`, `Equivalent request across providers, delta+snapshot idempotence and tool-result negative cases.`, `Opt-in capability instruction shape; production default remains disabled.`, `Detach/observer/replay cursor fixture retaining QA checkpoint without adding production draft storage.`
- **smoke** — Keep production behavior and bundle boundaries stable while the incomplete capability remains off.
  - Subjects: `Backend build and extension TypeScript noEmit checks`, `Extension bundle import boundary inspection`, `Existing legacy selection/plain assistant/permission/queue regression suites`
  - Fixtures: `Before/after event snapshots with QA disabled and unchanged legacy markers.`, `Bundle dependency check confirming no daemon/storage/provider imports from the new pure contract family.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Every supported request variant and multi-question group validates and emits exactly one nonactionable candidate from all provider fixtures.`, `Canonicalization/replay fixtures preserve question/option order and ids.` |
| `ac2` | `Full required/optional x boolean/single/multiple/text x allowed-feedback matrix through schema and semantic validator.`, `Submitted false, comment, alternative, optional omissions and configured selection bounds; partial drafts remain valid while incomplete.` |
| `ac3` | `Closed-schema negatives and size/Unicode/duplicate-id/cardinality failures emit diagnostics and no candidate.`, `Memory store rejects invalid/conflicting/foreign mutations with no revision/state change; truncated/nested/oversize parser cases never become actionable.` |
| `ac4` | `QA-disabled golden event comparisons for legacy selections, malformed legacy markers and plain assistant output.`, `Permission/tool-result separation and legacy decoder-state restore regressions.`, `New QA candidate never calls runTurn, decides a permission or enables a production widget.` |

## 9. Migration

**State before:** Analyze context s1.analyzeBundles[0] locates the current private legacy selection parser and common assistant decoder. s1.analyzeBundles[1] records current chat session/queue integration; there is no Q&A schema, candidate event or QA checkpoint. Current behavior must remain the default.

**State after:** Pure shared Q&A schema/type/validation/state vocabulary and memory reference are available to later stories. The existing adapter can decode the new envelope only with explicit test/development opt-in; all production callers remain off. Optional parser checkpoint fields are absent in ordinary old sessions and are not Q&A draft storage.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Introduce new pure contract/schema/state family and strict fixtures with no production consumer behavior change. — ↩ rollbackable
2. Add optional candidate/diagnostic event and parser-checkpoint transport vocabulary; old absent fields retain the current decoder behavior. — ↩ rollbackable
3. Wire explicit opt-in assistant decoding through recorded/fake provider and observer/resume paths; keep production authoring disabled until S004 qualification. — ↩ rollbackable _(needs: `insrc.chat.structuredQa.enabled=false for production callers`)_

**Backward compat:** Legacy insrc:select payload/event semantics and default plain assistant output are unchanged. Missing optional QA checkpoint means no QA state. S001 creates no production Q&A-bearing head, queue schema cutover, native tool or permission change, so rollback removes only unused new capability code and optional test checkpoints. On unknown/corrupt opt-in checkpoint, refuse QA replay diagnostically rather than pretending an old decoder understands it. S003/S004 own persistent compatibility and release cutover.

## 10. Alternatives considered

### 10.1 a1: Schema-first closed variants with generated TypeScript types — **CHOSEN**

One authoritative fixed question dialect supplies runtime validation and inferred public types.

Define closed versioned schema fragments with literal type discriminants and infer TypeScript data types using the already installed TypeBox support. Explicit oneOf composition retains the approved mutually exclusive wire variants; semantic checks handle uniqueness, configured answer rules and aggregate UTF-8 bounds beyond structural schema.

Keep lifecycle/port interfaces in the same shared contract family. A pure incremental decoder reports candidate requests and diagnostics; one memory binding exercises revision and immutable-outcome semantics without production persistence or provider dispatch.

### 10.2 a2: Handwritten public interfaces plus independently authored JSON Schema

Keep readable interfaces and a parallel closed runtime schema, pinned by parity tests.

Author TypeScript interfaces matching approved sc1/sc2/sc5 and separately maintain JSON Schema for requests/responses. Use the same semantic validators and decoder/memory behavior as a1, leaving downstream shared contracts identical.

This mirrors current hand-authored event unions but creates two sources for every wire property and optionality rule. Bidirectional positive/negative fixtures and compile assertions reduce divergence, though every later schema edit must still update both representations.

**Rejected because:** Behavior is feasible, but sc1's clear consistent contract is weaker with independently maintained shapes.

## 11. References

- **[[c1]]** `analyze-bundle` `s1.analyzeBundles[0]`
- **[[c2]]** `analyze-bundle` `s1.analyzeBundles[1]`
- **[[c3]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/HLD.md`
- **[[c4]]** `step-output` `s4`
- **[[c5]]** `step-output` `s5`
- **[[c6]]** `step-output` `s6`
- **[[c7]]** `step-output` `s7`
- **[[c8]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/DEF.md`
- **[[c9]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:637`
- **[[c10]]** `code` `package.json`

## Citations

- **[[c1]]** `analyze-bundle` `s1.analyzeBundles[0]`
- **[[c2]]** `analyze-bundle` `s1.analyzeBundles[1]`
- **[[c3]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/HLD.md`
- **[[c4]]** `step-output` `s4`
- **[[c5]]** `step-output` `s5`
- **[[c6]]** `step-output` `s6`
- **[[c7]]** `step-output` `s7`
- **[[c8]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/DEF.md`
- **[[c9]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:637`
- **[[c10]]** `code` `package.json`
