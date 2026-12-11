<!-- insrc:artifact LLD-d6f09b5fbc40086c-s1 -->

# LLD: STORY-d6f09b5fbc40086c-s1 — Make insrc_present host-independent for CLI sessions

## Summary

**Epic:** `make-insrc-present-host-independent-cli`
**HLD base run:** `wf-1796971775414-y2dyxj`
**HLD effective hash:** `d6f09b5fbc40...`
**Seeded from:** `SPEC-a96d21a67f1b1a93`

This Story makes insrc_present know who is calling and from where: callers declare an invoker (VS Code, JetBrains, or a Claude/Codex/Vibe CLI) and a mode (desktop or remote), and the answer returns a per-name status plus a resolved document descriptor (canonical id, title, kind, repo-relative and absolute path, pending review state, version digest) with a presentationHint computed from kind, invoker and mode — open in the browser on a desktop, markdown sections in the conversation over SSH, or exactly the full path when nothing can view it. Legacy presented/notPending semantics and the IDE review-pane flow are unchanged.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Error paths](#5-error-paths)
6. [Test strategy](#6-test-strategy)
7. [Migration](#7-migration)
8. [Alternatives considered](#8-alternatives-considered)
9. [References](#9-references)

## 1. Epic impact analysis

**Does not apply**: Standalone story seeded from the approved spec; no other story of this unit has an approved BUILD, so there is nothing already built to analyse.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** public

### 3.1 `handleInsrcPresent`

```typescript
handleInsrcPresent(args: InsrcPresentArgs, deps?: InsrcPresentDeps): Promise<{ content: { type: 'text'; text: string }[]; isError?: boolean }>
```

**Parameters:**
- `documents: readonly string[] (1 to PRESENT_MAX_DOCUMENTS=20 names: artifact ids or repo-relative paths)` — The declared document names a turn is presenting for review.
- `invoker: 'vscode' | 'jetbrains' | 'cli-claude' | 'cli-codex' | 'cli-vibe' | undefined` _(optional)_ — Who is presenting: the VS Code or JetBrains review pane, or the named CLI host. Optional; omitted by IDE callers and tolerated as omitted for legacy callers, but an unlisted value is refused. Declared values shape the presentationHint, never authorization.
- `mode: 'desktop' | 'remote' | undefined` _(optional)_ — The presenting environment: desktop (a GUI browser can open) or remote (an interactive terminal without a usable browser, e.g. SSH). Optional with the same refuse-invalid rule; pairs with invoker to select the hint.
- `repo: string | undefined` _(optional)_ — Registered repo path; defaults to the session repo the same way it does today.

**Returns:** `JSON text { presented: string[], notPending: string[], documents: InsrcPresentDocument[], correctionDigests?, correctionContent? }` — presented/notPending keep their exact legacy meaning. documents[] is the new per-name record: status plus, for resolved names, the descriptor (requestedName, artifactId, title, kind, repoRelativePath, absolutePath, reviewState, headHash) and a presentationHint — 'browser' for a desktop CLI invoker (Markdown documents open in the detected default browser with a suggested Markdown-viewer extension for that browser type; HTML documents open directly), 'conversation' for a remote CLI invoker (the complete Markdown document is presented in bounded sections in the conversation), 'path-only' when no handler exists (exactly the full absolute path). IDE invoker entries omit the hint: the review-pane flow is unchanged. An omitted invoker/mode keeps the hint off entirely (host-neutral answer, today's behavior).

**Errors:**
- `invalid-arguments` when documents missing, empty, over 20 entries, or holding empty/non-string names (unchanged).
- `invalid-invoker-or-mode` when invoker or mode present but not one of the listed values — refused like any other malformed input, never defaulted or guessed.
- `repo-unresolved` when no repo passed and no registered session repo (unchanged).
- `repo-schema-refusal` when the resolved repo fails the schema gate (unchanged).
- `daemon-error` when the pending-list read returns a structured { error } — reported in every documents[] entry as status daemon-error with the reason, in addition to the existing isError answer.

**Preconditions:**
- The repo is registered with the daemon (unchanged).
- The pending list is readable; correction-presentable check tolerates an older daemon exactly as today (fallthrough to the primary match).

**Postconditions:**
- Read-only: no artifact state, lifecycle status or file changes (NFR1).
- Legacy presented/notPending membership is bit-identical to today for every input (CR10).
- Every declared name has exactly one documents[] entry, in request order after deduplication.
- A no-handler document answers status no-handler with exactly the absolute path, whatever the invoker or mode (spec).
- The invoker/mode inputs shape presentation guidance only; they never alter resolution, matching or approval semantics.

### 3.2 `pendingWorkflow`

```typescript
pendingWorkflow(req: { repo: string }, deps?: UnaryRpcDeps): Promise<WorkflowPendingResult | WorkflowPendingError>
```

**Parameters:**
- `repo: string` — Registered repo path forwarded to the daemon workflow.pending IPC.

**Returns:** `WorkflowPendingResult { artifacts: readonly PendingArtifact[] } | WorkflowPendingError { error: string }` — Consumed as-is: PendingArtifact already carries artifactId, kind, title, mdPath (repo-relative), workItemId, openQuestionCount and state — the descriptor assembles from it. The payload gains one additive field, headHash, so each descriptor binds the exact content version the agent presents.

**Errors:**
- `structured-error` when repo-unresolved or unreadable store, relayed verbatim and distinct from an empty artifact list (unchanged).

**Preconditions:**
- The workflow.pending IPC remains the single pending-state authority; the handler never scans artifacts itself.

**Postconditions:**
- Additive only: existing consumers of PendingArtifact see one new optional-to-read field.

## 4. Data model changes

### 4.1 `InsrcPresentArgs (the tool's input contract)` — field-add

Gains invoker?: 'vscode' | 'jetbrains' | 'cli-claude' | 'cli-codex' | 'cli-vibe' and mode?: 'desktop' | 'remote'. Both optional: omission keeps the host-neutral answer exactly as today (IDE callers and legacy callers), while any present-but-unlisted value is refused with the invalid-invoker-or-mode error rather than defaulted. The values are declarative identity from the calling agent — they select presentation guidance and are never used for authorization or to bypass any gate.

```
+ invoker?: PresentInvoker; + mode?: PresentMode
```

**Call sites:**
- `src/mcp/server.ts:1321`
- `src/mcp/__tests__/present-dispatch.test.ts`
- `src/mcp/__tests__/fixtures/tool-surface.golden.json`

### 4.2 `InsrcPresentResult (handleInsrcPresent's JSON answer)` — field-add

Adds documents: InsrcPresentDocument[] — one entry per declared name (deduplicated, request order preserved), the per-name resolution record. presented, notPending, correctionDigests and correctionContent are untouched in name and membership semantics; documents[] is the authoritative new field and presented/notPending are documented as legacy views of it (CR10: legacy presented means resolved-pending-document, never confirmed display).

```
+ documents: InsrcPresentDocument[]
```

**Call sites:**
- `src/mcp/server.ts:1321`
- `src/mcp/__tests__/present-dispatch.test.ts`
- `src/mcp/__tests__/fixtures/tool-surface.golden.json`

### 4.3 `InsrcPresentDocument (new type)` — new

The per-name record: requestedName (verbatim declared name); status: 'resolved' | 'ambiguous' | 'unknown' | 'not-pending' | 'missing-file' | 'unreadable' | 'daemon-error' | 'no-handler'; and for resolved entries artifactId, title, kind (PendingKind), repoRelativePath (mdPath as read), absolutePath (repoPath joined with mdPath), reviewState (the pending record's state), headHash (version digest), presentationHint?: 'browser' | 'conversation' | 'path-only'. The hint is computed from kind x invoker x mode: desktop CLI -> browser (with the extension suggestion for Markdown in the steering), remote CLI -> conversation, no usable handler -> path-only, IDE invoker or omitted invoker/mode -> no hint. For 'ambiguous', 'unknown', 'not-pending', 'missing-file', 'unreadable' and 'daemon-error' the entry carries requestedName plus a one-line reason (CR2).

```
new interface InsrcPresentDocument { requestedName: string; status: PresentStatus; reason?: string; artifactId?: string; title?: string; kind?: PendingKind; repoRelativePath?: string; absolutePath?: string; reviewState?: string; headHash?: string; presentationHint?: 'browser' | 'conversation' | 'path-only' }
```

**Call sites:**
- `src/mcp/server.ts:1321`
- `src/mcp/__tests__/present-dispatch.test.ts`

### 4.4 `PendingArtifact (workflow.pending payload)` — field-add

The daemon-side pending record gains headHash: string — the raw file hash (journal.ts's headHashOf) of the exact mdPath content at scan time, so an insrc_present descriptor binds the version the agent presents and a later content change is detectable (CR1/CR8) without re-reading the document on the MCP side. Computed only when mdPath is non-empty; '' otherwise, mirroring the mdPath best-effort contract.

```
+ headHash: string
```

**Call sites:**
- `src/workflow/pending.ts:51`
- `src/mcp/daemon-stream.ts:339`

### 4.5 `Canonical steering text (insrc_present presentation rules)` — field-modify

The present-ask-approve discipline section in src/prompts/steering-block.md gains: the invoker/mode declaration rule (a CLI agent declares its invoker and mode in every insrc_present call; an IDE-pane turn omits them), and the per-invoker presentation rules (CR6): a desktop CLI session opens a resolved HTML artifact or Markdown document in the detected default browser, suggesting a Markdown-viewer browser extension for that browser type (insrc builds no renderer); a remote CLI session presents the complete Markdown document in bounded sections in the conversation, the host's native markdown rendering being the viewer; a path-only hint means printing the full absolute path with no display claim. Resolution or opening is never approval; the explicit in-chat yes rule is unchanged. The mirrored copies in AGENTS.md and both IDE plugins follow, and present-steering tests move with the text.

```
steering prose + present-steering test expectations updated
```

**Call sites:**
- `src/prompts/steering-block.md`
- `src/mcp/__tests__/present-steering.test.ts`
- `vscode-plugin/assets/steering-block.md`
- `jetbrains-plugin/build/resources/main/insrc/steering-block.md`

## 5. Error paths

**Error cases**

- **invoker or mode present but not one of the listed values** (recoverable)
  - Detection: Argument validation rejects any unlisted invoker/mode string, the same layer that rejects an empty or oversized documents array
  - Response: invalid-invoker-or-mode refusal naming the accepted values; no partial answer, no guessing
  - User impact: The agent corrects its declaration; a typo never silently selects the wrong presentation path
- **The daemon pending-list read fails (repo-unresolved or unreadable store, structured { error })** (recoverable)
  - Detection: pendingWorkflow returns { error } exactly as today
  - Response: The existing isError text answer is kept, and every documents[] entry carries status daemon-error with the relayed reason
  - User impact: The agent tells the user the pending list cannot be read and asks nothing for approval
- **A declared name matches more than one pending document (a bare PLAN.md among several Stories)** (recoverable)
  - Detection: The primary match count for the name is not exactly 1 and the correction path did not resolve it
  - Response: documents[] entry status ambiguous with a reason naming the collision; legacy notPending unchanged
  - User impact: The agent re-declares with a longer, unambiguous path
- **A declared name matches nothing (typo or non-artifact path)** (recoverable)
  - Detection: No primary match and no correction-fallback match
  - Response: documents[] entry status unknown with a short reason; legacy notPending unchanged
  - User impact: The agent corrects the name before presenting
- **A declared name is a real artifact that is not pending (already approved or rejected)** (recoverable)
  - Detection: The name is well-formed but absent from the pending list and the correction check
  - Response: documents[] entry status not-pending with a short reason; legacy notPending unchanged
  - User impact: The agent reports there is nothing awaiting a decision for it
- **A resolved pending document's mdPath does not exist on disk** (recoverable)
  - Detection: Descriptor assembly stats the resolved path and finds it missing
  - Response: documents[] entry status missing-file with the path and reason, while the legacy arrays keep today's membership (the pending record itself is valid) — the new status exposes the distinction CR2/CR10 require
  - User impact: The agent reports the document cannot be shown because its file is gone, and does not ask for approval of unread content
- **A resolved document file exists but cannot be read (permissions, I/O error)** (recoverable)
  - Detection: The stat/read at descriptor assembly fails
  - Response: documents[] entry status unreadable with the path and reason; legacy membership unchanged
  - User impact: The agent reports the failure honestly instead of claiming display
- **A declared name is hash-mismatched (correction target)** (recoverable)
  - Detection: correctionPresentableWorkflow resolves it, exactly as today
  - Response: The existing correctionDigests/correctionContent answer is kept, and the documents[] entry is status resolved with the correction headHash as its version digest — never re-matched against the primary list (round 5 finding 3 ordering preserved)
  - User impact: The correction flow is unchanged for the caller
- **An older daemon does not know workflow.correctionPresentable** (recoverable)
  - Detection: The correction call throws or answers malformed, exactly as today
  - Response: Correction fallthrough to the primary match as today; every documents[] entry still resolves from the pending list alone
  - User impact: Degraded to today's behavior, never worse
- **A document changes between presentation and approval (CR8 race)** (recoverable)
  - Detection: The descriptor's headHash differs from the content at approval time — the approve path's existing freshness check
  - Response: insrc_workflow_approve already refuses stale content; the steering instructs the agent to disclose the change and re-present the updated version before asking again
  - User impact: No approval against stale presentation consent; the user re-reviews the updated document

**Edge cases**

| Input | Expected |
| :--- | :--- |
| invoker omitted, mode omitted (IDE pane turn or a legacy caller) | Exactly today's host-neutral answer: descriptors present, no presentationHint, legacy arrays unchanged. |
| invoker declared without mode, or mode without invoker | Accepted; the hint computation treats the missing half as unspecified and answers the conservative hint for what is known (a CLI invoker without a mode gets the conversation hint, the safe default; a lone mode without a CLI invoker changes nothing). |
| invoker 'vscode' or 'jetbrains' with any mode | Resolved entries omit the presentationHint; the review-pane flow is unchanged, and the IDE presenter ignores documents[] entirely. |
| invoker 'cli-vibe' (or cli-claude / cli-codex) with mode 'desktop', resolved Markdown document | presentationHint 'browser'; the steering adds the suggested Markdown-viewer extension for the detected browser type; no in-repo renderer is involved. |
| invoker cli-* with mode 'remote', resolved Markdown document | presentationHint 'conversation': the agent presents the complete document in bounded sections, the host's native markdown rendering being the viewer. |
| A resolved document with no CLI handler (an HTML companion kind) | status no-handler, presentationHint 'path-only', exactly the absolute path in the entry — whatever the invoker or mode. |
| A name declared twice in one call | Deduplicated once, exactly as today; a single documents[] entry in first-occurrence position, and presented/notPending report it once. |
| An uppercase artifact id for a record stored lowercase (or vice versa) | Case-insensitive artifact-id comparison preserved (namesPending); the descriptor echoes the canonical artifactId from the pending record, not the caller's casing. |
| A document-less pending artifact (AMD amendment, mdPath '') | documents[] entry is resolved with kind AMD and no repoRelativePath; absolutePath points at the lifecycle record under .insrc/artifacts (the record the review pane opens through the evidence read), presentationHint path-only, and the steering has the agent present the record's description/body with no display claim beyond that. |
| A declared HTML companion path (e.g. a sequence-diagram.html next to an artifact) | Not a pending artifact, so it answers not-pending/unknown exactly as today; the spec's no-handler rule applies to resolved pending documents, and the steering covers companions by naming them unrendered with their path (CR9). |
| More than 20 declared names | Unchanged validation refusal; documents[] never exists for a refused call. |

**Invariants to preserve**

- Legacy presented/notPending membership and semantics are bit-identical for every input; presented means resolved pending document, never confirmed display. [[c1]]
- The invoker/mode inputs are declarative presentation guidance: they select the hint and never alter resolution, matching, authorization or any approval gate. [[c3]]
- Resolution, opening or reading a document is never user consent; approval still requires the explicit in-chat yes through insrc_workflow_approve. [[c1]]
- insrc_present never launches editors, browsers, shells or servers; viewer activation is host-owned (CR4). [[c2]]
- Presentation is Markdown-only; when no document handler is found the answer carries exactly the full absolute file path and nothing more. [[c1]]
- The daemon stays the single pending-state authority: the MCP handler never scans artifact stores itself. [[c3]]
- Document contents and paths are untrusted input: no command execution, no traversal beyond the resolved repo-relative path, no approval action from content (change-request scope rule). [[c2]]
- No HTML rendering, HTML-to-markdown conversion, text-mode browser or terminal pager is introduced, and unrendered visuals are labeled truthfully (CR9). [[c1]]

## 6. Test strategy

**Test framework:** `The repo's own test coordinator: npm test (node scripts/test-harness/run.mjs) with node:test suites under src/**/__tests__, fast selectors for src/mcp and src/workflow, and the shared present-dispatch/review-presenter parity vectors kept in step across sides.`

**Test levels**

- **unit** — Pin the extended dispatch: invoker/mode validation, per-name documents[] statuses, descriptor assembly, hint computation, legacy-field parity and unchanged core validation, all through the existing InsrcPresentDeps seams.
  - Subjects: `src/mcp/__tests__/present-dispatch.test.ts — extended: invoker/mode acceptance (each listed value), refusal of unlisted values, omission keeping the host-neutral answer; hint mapping table (cli-*+desktop -> browser, cli-*+remote -> conversation, no-handler -> path-only, IDE or omitted -> no hint, cli invoker without mode -> conversation); documents[] entry per declared name in request order after dedup; all statuses with reasons; resolved descriptor fields (canonical artifactId, title, kind, repoRelativePath, joined absolutePath, reviewState, headHash); case-insensitive artifact id and exact-or-suffix path matching preserved; correction-fallback interplay (round 5 finding 3); older-daemon correction fallthrough; 20-name cap and core validation refusals unchanged`, `src/workflow/__tests__/pending.test.ts — extended: PendingArtifact.headHash is the raw file hash of the exact mdPath content at scan time, '' for an empty mdPath, and the scan still maps structured failures to { error } distinct from an empty list`
  - Fixtures: `Existing fake pendingWorkflow/correctionPresentableWorkflow deps in present-dispatch.test.ts`, `A temp-directory fixture with an on-disk .md file, a missing mdPath target and an unreadable (chmod 000) file for missing-file/unreadable statuses`, `A fixture PendingArtifact set covering every PENDING_KIND plus an mdPath '' AMD record, with the lifecycle record path under .insrc/artifacts asserted for the document-less case`
- **contract** — Hold the cross-host contracts: the registered tool surface (including the new invoker/mode input description) and the canonical steering rules every host agent reads.
  - Subjects: `src/mcp/__tests__/fixtures/tool-surface.golden.json — updated golden for the revised insrc_present description and the invoker/mode parameters`, `src/mcp/__tests__/present-steering.test.ts — extended to the rewritten rules: the invoker/mode declaration rule for CLI agents, desktop browser + suggested Markdown-viewer extension, SSH bounded conversation sections, path-only printing for no-handler, resolution never being approval`
  - Fixtures: `The updated steering-block text mirrored into AGENTS.md and both IDE plugin copies (asserted by the existing mirror assertions in present-steering.test.ts)`
- **integration** — Prove the descriptor against a real daemon pending scan and a real filesystem, not only fakes.
  - Subjects: `src/workflow/__tests__/pending.test.ts integration path (handleWorkflowPending against a real artifact store fixture) — headHash matches journal.ts's headHashOf for the stored document bytes`, `A present-dispatch integration case resolving names against the shared fake daemon fixtures with real temp files on disk`
  - Fixtures: `The existing pending.test.ts artifact-store fixtures`
- **live** — One manual live check, reported honestly as run-or-not: a real CLI session declares its invoker and mode, calls the rebuilt insrc_present and presents a resolved Markdown document per the returned hint and new steering.
  - Subjects: `Live manual evidence recorded in the BUILD record: insrc_present with { invoker: 'cli-vibe', mode: 'desktop' | 'remote' } on a real pending artifact, descriptor and hint visible in the answer, presentation per the hint, approval still requiring the explicit in-chat yes`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `present-dispatch.test.ts: every declared name yields exactly one documents[] entry in request order after dedup, with a resolution status and, for resolved names, the complete descriptor (artifactId, title, kind, repoRelativePath, absolutePath, reviewState, headHash)` |
| `ac2` | `present-dispatch.test.ts legacy-parity vectors: presented/notPending membership bit-identical to the pre-change answers across the shared fixture set, including ambiguous, unknown, already-approved and correction-fallback names` |
| `ac3` | `present-dispatch.test.ts invoker/mode validation: every listed value accepted, every unlisted value refused with the accepted list in the error, omission answering exactly the pre-change shape` |
| `ac4` | `present-dispatch.test.ts hint-mapping table: cli-*+desktop -> browser, cli-*+remote -> conversation, no-handler -> path-only, IDE invoker -> no hint, cli invoker without mode -> conversation` |
| `ac5` | `present-dispatch.test.ts failure statuses: missing-file, unreadable and daemon-error entries carry actionable reasons and no false success; present-steering.test.ts asserts the steering states the path-only rule and that nothing claims display` |
| `ac6` | `present-steering.test.ts: the rewritten rules cover the invoker/mode declaration rule, desktop browser opening with a suggested Markdown-viewer extension, SSH bounded conversation sections, and resolution/display never constituting approval; tool-surface.golden.json matches the revised description and parameters` |
| `ac7` | `pending.test.ts: headHash binds the exact scanned content and is absent only for an empty mdPath; the CR8 race is disclosed by a changed headHash at approval time (approve-side freshness refusal asserted by the existing approve suite)` |

## 7. Migration

**State before:** insrc_present answers { presented, notPending, optional correctionDigests/correctionContent } from the pending list read via workflow.pending; InsrcPresentArgs holds only documents and repo; PendingArtifact carries artifactId, kind, title, mdPath, workItemId, openQuestionCount, state but no content version. The tool description and the canonical steering say the chat opens the declared documents in its review pane — true only for the VS Code host; a CLI host gets no identity, paths, statuses or presentation guidance, and no CLI presentation rules exist.

**State after:** InsrcPresentArgs gains optional invoker (vscode | jetbrains | cli-claude | cli-codex | cli-vibe) and mode (desktop | remote), with unlisted values refused; the answer additionally carries documents[] (per-name status + descriptor with canonical artifactId, title, kind, repoRelativePath, absolutePath, reviewState, headHash, and a presentationHint of browser / conversation / path-only computed from kind x invoker x mode); PendingArtifact gains headHash at the daemon scan; the tool description and canonical steering (plus all mirrored copies) state the invoker/mode declaration rule and the host-specific presentation rules — desktop browser with a suggested Markdown-viewer extension, SSH bounded conversation sections, no-handler answers exactly the full absolute path, and resolution never being approval.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add headHash to PendingArtifact in src/workflow/pending.ts (journal.ts's headHashOf of the mdPath bytes at scan time; '' when mdPath is empty) with pending.test.ts coverage. Purely additive on the workflow.pending IPC. — ↩ rollbackable
2. Extend handleInsrcPresent in src/mcp/server.ts: invoker/mode argument validation (optional, refuse unlisted values), the documents[] assembly (per-name status + descriptor, path join, missing-file/unreadable detection, AMD record path for document-less kinds, correction-fallback interplay preserved) and the presentationHint computation from kind x invoker x mode, keeping legacy arrays bit-identical; extend present-dispatch.test.ts with the validation, hint-mapping, parity and status cases. — ↩ rollbackable
3. Rewrite the insrc_present registration description (including the invoker/mode parameters) and the canonical steering block (src/prompts/steering-block.md) with the declaration rule and CLI presentation rules; update the mirrored copies (AGENTS.md, vscode-plugin/assets/steering-block.md, jetbrains-plugin/build/resources/main/insrc/steering-block.md), the tool-surface golden fixture and present-steering.test.ts. — ↩ rollbackable
4. Run the VS Code presenter regression suites untouched-side (review-presenter.test.ts, cli-adapter.test.ts and neighbors) to prove the presenter and transcript mappers see no behavior change. — ↩ rollbackable _(needs: `steps 1-3 landed`)_

**Backward compat:** invoker and mode are optional: an IDE-pane turn, a legacy caller and every existing test omit them and receive exactly today's answer. presented/notPending/correctionDigests/correctionContent keep their exact names and membership semantics, so the VS Code review presenter, the Claude/Codex transcript mappers and every existing caller work unchanged (CR10). documents[] and the hint are additive; unknown output fields are ignored by existing consumers. A newer MCP layer against an older daemon tolerates the missing headHash (the correction-path fallthrough already models this tolerance) and omits the version digest rather than failing. No stored data changes shape: the pending list is computed at read time, so there is no stored payload to migrate.

## 8. Alternatives considered

### 8.1 a1: Additive descriptor answer with invoker/mode inputs and a computed presentationHint — **CHOSEN**

One tool stays; args gain optional invoker and mode; the answer grows documents[] (status + descriptor) and each resolved entry carries a presentationHint computed from kind x invoker x mode; content stays with the host's own file reads.

Keep insrc_present as the single declaration surface. InsrcPresentArgs gains invoker?: 'vscode' | 'jetbrains' | 'cli-claude' | 'cli-codex' | 'cli-vibe' and mode?: 'desktop' | 'remote', both optional (omission keeps today's host-neutral answer; invalid values are refused like any other malformed input). handleInsrcPresent additively answers documents[] — one entry per declared name with a resolution status and, for resolved names, the descriptor (canonical artifactId, title, kind, repoRelativePath, absolutePath, reviewState, headHash from the new PendingArtifact field) plus a presentationHint: browser (desktop CLI: open in the default browser; for Markdown, suggest a viewer extension for the detected browser type), conversation (remote CLI: present the complete Markdown document in bounded sections in the chat, the host's native markdown rendering being the viewer), or path-only (no handler: exactly the full absolute path). IDE invokers keep the review-pane flow; their entries omit the hint. Browser detection and opening remain host-side shell actions; the hint is guidance, not activation.

### 8.2 a2: Descriptor answer plus a separate bounded read-only content tool

The a1 shape, plus a new insrc document-section tool returning bounded content with continuation, for hosts whose file access cannot reach the serving filesystem.

Everything in a1, plus a new registered read-only MCP tool (e.g. insrc_doc_section) that takes a resolved name plus a section cursor and returns one bounded slice of the actual reviewable document, validated against the same pending-list resolution and repository scope rules.

**Rejected because:** Buys enforced bounding and a remote-fs fallback that the scoped interactive sessions do not need, at the cost of a second registered tool, a new content-read security surface (traversal/symlink validation the common case never uses), and golden/registration churn; brushes the artifact-browser non-goal.

### 8.3 a3: One multi-turn presentation tool with resolve and read phases

Rebuild insrc_present as a phase-driven tool: resolve answers descriptors and hints, read returns successive bounded sections, all in one surface.

Replace the single-shot answer with a phase-driven contract: phase resolve answers descriptors and hints (as a1), phase read(name, cursor) answers the next bounded section of one resolved document.

**Rejected because:** The largest contract break for every existing consumer: a stateful multi-turn tool cannot keep the stateless single-shot shape on the same surface, and CR10 requires the current shape to survive anyway — doubling churn while the host's own file reads already cover continuation in every scoped session.

## 9. References

- **[[c1]]** `prior-artifact` `docs/standalone/present-review-documents-cli-sessions-E20261211a96d21a6/SPEC.md` — "Presentation is Markdown-only: all tracked artifacts are authored in Markdown, and when no document handler is found for a document (HTML artifacts in a CLI session, or a browser-unavailable session),"
- **[[c2]]** `doc` `/home/subho/.insrc/daemon/plans/host-independent-document-presentation-change-request.md` — "Make insrc_present a host-independent declaration and document-resolution tool. IDEs can continue opening their review panes; Claude Code and Codex CLI sessions must be able to present the same docume"
- **[[c3]]** `code` `src/mcp/server.ts:1321` — "handleInsrcPresent — InsrcPresentArgs today holds only documents and repo; the handler reads the pending list via pendingWorkflow and correctionPresentableWorkflow, matches names with namesPending, an"
- **[[c4]]** `code` `src/workflow/pending.ts:51` — "interface PendingArtifact { artifactId; kind: PendingKind; title; mdPath; workItemId?; openQuestionCount; state: 'pending' } — the descriptor's identity, kind, title and path already cross this bounda"
- **[[c5]]** `code` `src/mcp/daemon-stream.ts:339` — "pendingWorkflow forwards to the daemon workflow.pending IPC; CorrectionPresentable carries requestedName, artifactId, headHash, description, body, citations."
- **[[c6]]** `step-output` `s1` — "The insrc_present surface and its consumers: dispatch in src/mcp/server.ts, contracts in src/mcp/daemon-stream.ts, steering in src/prompts/steering-block.md and its mirrors, the VS Code review present"
