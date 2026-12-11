<!-- insrc:artifact PLAN-d6f09b5fbc40086c-s1 -->

# Plan: STORY-d6f09b5fbc40086c-s1

## Summary

**Epic:** `make-insrc-present-host-independent-cli`
**LLD run:** `wf-1796971775414-y2dyxj`
**LLD effective hash:** `d6f09b5fbc40...`

The build lands one additive contract across four files and their tests: a version hash on the daemon pending payload, the invoker/mode-aware documents[] answer in the MCP dispatch, the rewritten tool description and steering rules mirrored everywhere, and the suites that pin the hint table, the validation refusals and the unchanged legacy behavior — finishing with regression sweeps proving the IDE side sees nothing change, plus one honest live CLI check.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: Standalone unit: no other story has an approved BUILD, so there is nothing already built to analyse.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Add headHash to the pending-artifact payload | S | — | — | unit: pending.test.ts — headHash equals headHashOf of the scanned mdPath bytes; '' for an empty mdPath; structured-error-vs-empty-list distinction unchanged; integration: pending.test.ts — handleWorkflowPending against the real artifact store fixture: headHash matches the stored document bytes | [[c3]] |
| 2 | **`t2`** Extend the insrc_present dispatch: invoker/mode inputs, documents[] descriptors, presentation hints | L | — | `t1` | unit: present-dispatch.test.ts — invoker/mode acceptance and refusal; hint-mapping table; per-name documents[] entry in request order after dedup; all statuses with reasons; descriptor fields incl. headHash | [[c1]] [[c2]] |
| 3 | **`t3`** Extend the dispatch and pending test suites | M | — | `t2` | unit: present-dispatch.test.ts — real on-disk temp fixtures produce missing-file and unreadable statuses against a valid pending record; parity vectors; older-daemon correction fallthrough; 20-name cap unchanged; integration: present-dispatch.test.ts — names resolved against the shared fake daemon fixtures with real temp files on disk | [[c4]] [[c5]] |
| 4 | **`t4`** Rewrite the tool description, canonical steering and mirrors | M | — | `t2` | unit: present-steering.test.ts — declaration rule, desktop browser + extension suggestion, SSH bounded sections, path-only rule, resolution never approval, asserted across every mirrored copy; unit: tool-surface.golden.json match — the revised insrc_present description and invoker/mode parameters | [[c6]] [[c7]] |
| 5 | **`t5`** Regression sweeps, plugin invariance and the live CLI check | S | — | `t3`, `t4` | smoke: Full src/mcp + src/workflow + vscode-plugin chat selectors pass; presenter and mapper suites pass untouched-side; live: Live manual evidence recorded in the BUILD record: insrc_present with { invoker: 'cli-vibe', mode: 'desktop' \\| 'remote' } on a real pending artifact, descriptor and hint visible in the answer, presentation per the hint, approval still requiring the explicit in-chat yes | [[c5]] [[c6]] |

### 2.1 TASK-d6f09b5fbc40086c-s1-t1 — Add headHash to the pending-artifact payload

Extend PendingArtifact in src/workflow/pending.ts with headHash: string — journal.ts's headHashOf of the exact mdPath bytes at scan time, '' when mdPath is empty — mirroring the mdPath best-effort contract; extend src/workflow/__tests__/pending.test.ts to pin the hash value against the stored bytes, the '' case, and the unchanged structured-error-vs-empty-list distinction.

**Acceptance checks:**
- PendingArtifact.headHash equals headHashOf of the scanned mdPath bytes and is '' exactly when mdPath is ''
- pending.test.ts covers the hashed case, the empty-mdPath case and the structured-error-vs-empty-list distinction unchanged
- The workflow.pending IPC change is additive; existing pending.test.ts cases pass unchanged

### 2.2 TASK-d6f09b5fbc40086c-s1-t2 — Extend the insrc_present dispatch: invoker/mode inputs, documents[] descriptors, presentation hints

In src/mcp/server.ts: add invoker/mode to InsrcPresentArgs (optional; present-but-unlisted values refused with the accepted list in the error, never defaulted); assemble the additive documents[] — one entry per declared name after dedup in request order with status resolved/ambiguous/unknown/not-pending/missing-file/unreadable/daemon-error/no-handler and reasons; for resolved names the descriptor (canonical artifactId, title, kind, repoRelativePath, joined absolutePath, reviewState, headHash) and the presentationHint computed from kind x invoker x mode (cli+desktop -> browser, cli+remote -> conversation, no-handler -> path-only, IDE or omitted -> none, cli without mode -> conversation); correction-fallback interplay preserved (round 5 finding 3 ordering); legacy presented/notPending bit-identical.

**Acceptance checks:**
- Every listed invoker/mode value accepted; every unlisted value refused with the accepted list; omission answers exactly the pre-change shape
- The hint-mapping table holds: cli-*+desktop -> browser, cli-*+remote -> conversation, no-handler -> path-only, IDE invoker -> no hint, cli invoker without mode -> conversation
- Each declared name yields exactly one documents[] entry in request order after dedup, with status and, for resolved names, the complete descriptor incl. headHash from t1
- A document-less pending artifact (mdPath '') answers resolved with kind AMD, no repoRelativePath, the .insrc/artifacts record path as absolutePath, and presentationHint path-only
- presented/notPending membership is bit-identical to the pre-change answers across the shared fixture set

### 2.3 TASK-d6f09b5fbc40086c-s1-t3 — Extend the dispatch and pending test suites

Extend src/mcp/__tests__/present-dispatch.test.ts with: invoker/mode validation cases, the full hint-mapping table, per-status cases (ambiguous, unknown, not-pending, missing-file, unreadable, daemon-error, no-handler), descriptor-field assertions, legacy-parity vectors, correction-fallback and older-daemon fallthrough cases, and the unchanged 20-name cap; keep the shared present-dispatch/review-presenter parity vectors in step.

**Acceptance checks:**
- present-dispatch.test.ts covers every status, the hint table, both validation refusals and the parity vectors, all through the existing InsrcPresentDeps seams
- The missing-file and unreadable statuses are produced from real on-disk fixtures (an existing .md, an absent target, an unreadable file) against a valid pending record — not fabricated payload errors
- The full src/mcp and src/workflow fast selectors pass

### 2.4 TASK-d6f09b5fbc40086c-s1-t4 — Rewrite the tool description, canonical steering and mirrors

Rewrite the insrc_present registration description in src/mcp/server.ts (documents[] semantics, invoker/mode parameters, host-owned presentation, path-only rule) and the present-ask-approve section of src/prompts/steering-block.md (the invoker/mode declaration rule for CLI agents; desktop: open in the detected default browser and suggest a Markdown-viewer extension for that browser type; remote: present the complete Markdown document in bounded sections in the conversation; path-only: print the full absolute path with no display claim; resolution is never approval); update the mirrored copies (AGENTS.md, vscode-plugin/assets/steering-block.md, jetbrains-plugin/build/resources/main/insrc/steering-block.md), src/mcp/__tests__/fixtures/tool-surface.golden.json and src/mcp/__tests__/present-steering.test.ts.

**Acceptance checks:**
- tool-surface.golden.json matches the revised description and parameter list exactly
- present-steering.test.ts asserts the declaration rule, all three presentation rules and the never-approval rule across every mirrored copy
- The steering mirrors in AGENTS.md and both IDE plugins carry the same text as the canonical block

### 2.5 TASK-d6f09b5fbc40086c-s1-t5 — Regression sweeps, plugin invariance and the live CLI check

Run the VS Code presenter and transcript-mapper suites untouched-side (review-presenter.test.ts, cli-adapter.test.ts and neighbors) to prove no IDE behavior change; run the full src/mcp + src/workflow + vscode-plugin chat selectors; then perform the live manual check: a real CLI session declares invoker and mode, calls the rebuilt insrc_present on a real pending artifact and presents the document per the returned hint, recording honest run-or-not evidence.

**Acceptance checks:**
- The presenter and mapper suites pass without modification to their fixtures or sources
- The full mcp/workflow/plugin selectors pass
- The live check is recorded with its actual outcome (run or not run), descriptor and hint visible in the real answer, approval still requiring the explicit in-chat yes

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| src/mcp/__tests__/present-dispatch.test.ts — extended: invoker/mode acceptance (each listed value), refusal of unlisted values, omission keeping the host-neutral answer; hint mapping table (cli-*+desktop -> browser, cli-*+remote -> conversation, no-handler -> path-only, IDE or omitted -> no hint, cli invoker without mode -> conversation); documents[] entry per declared name in request order after dedup; all statuses with reasons; resolved descriptor fields (canonical artifactId, title, kind, repoRelativePath, joined absolutePath, reviewState, headHash); case-insensitive artifact id and exact-or-suffix path matching preserved; correction-fallback interplay (round 5 finding 3); older-daemon correction fallthrough; 20-name cap and core validation refusals unchanged | `t2`, `t3` |
| src/workflow/__tests__/pending.test.ts — extended: PendingArtifact.headHash is the raw file hash of the exact mdPath content at scan time, '' for an empty mdPath, and the scan still maps structured failures to { error } distinct from an empty list | `t1` |
| src/mcp/__tests__/fixtures/tool-surface.golden.json — updated golden for the revised insrc_present description and the invoker/mode parameters | `t4` |
| src/mcp/__tests__/present-steering.test.ts — extended to the rewritten rules: the invoker/mode declaration rule for CLI agents, desktop browser + suggested Markdown-viewer extension, SSH bounded conversation sections, path-only printing for no-handler, resolution never being approval | `t4` |
| src/workflow/__tests__/pending.test.ts integration path (handleWorkflowPending against a real artifact store fixture) — headHash matches journal.ts's headHashOf for the stored document bytes | `t1` |
| A present-dispatch integration case resolving names against the shared fake daemon fixtures with real temp files on disk | `t3` |
| Live manual evidence recorded in the BUILD record: insrc_present with { invoker: 'cli-vibe', mode: 'desktop' \| 'remote' } on a real pending artifact, descriptor and hint visible in the answer, presentation per the hint, approval still requiring the explicit in-chat yes | `t5` |

## 4. References

- **[[c1]]** `prior-artifact` `LLD s1 contractDetails — handleInsrcPresent: invoker/mode inputs, documents[] return, errors` — "handleInsrcPresent(args, deps?) — invoker?: 'vscode' | 'jetbrains' | 'cli-claude' | 'cli-codex' | 'cli-vibe'; mode?: 'desktop' | 'remote'; returns { presented, notPending, documents, correctionDigests"
- **[[c2]]** `prior-artifact` `LLD s1 dataModelChanges — InsrcPresentArgs, InsrcPresentResult, InsrcPresentDocument, presentationHint` — "documents[] is the new additive per-name record: status plus, for resolved names, the descriptor and a presentationHint computed from kind x invoker x mode."
- **[[c3]]** `prior-artifact` `LLD s1 dataModelChanges — PendingArtifact headHash` — "The daemon-side pending record gains headHash: string — the raw file hash (journal.ts's headHashOf) of the exact mdPath content at scan time; '' when mdPath is empty."
- **[[c4]]** `prior-artifact` `LLD s1 errorPaths — statuses, validation and edge cases` — "invalid-invoker-or-mode refusal naming the accepted values; per-name statuses resolved/ambiguous/unknown/not-pending/missing-file/unreadable/daemon-error/no-handler with one-line reasons."
- **[[c5]]** `prior-artifact` `LLD s1 testStrategy — suites and acceptance mapping` — "present-dispatch.test.ts, present-steering.test.ts, pending.test.ts, tool-surface.golden.json; ac1-ac7 pin descriptors, parity, validation, the hint table, failure statuses, steering and headHash."
- **[[c6]]** `prior-artifact` `LLD s1 migration — state before/after, ordered steps, backward compat` — "Four ordered rollbackable migration steps: pending headHash; dispatch extension; description + steering + mirrors + golden; plugin regression suites."
- **[[c7]]** `prior-artifact` `LLD s1 dataModelChanges — canonical steering text rewrite` — "The present-ask-approve discipline section gains the invoker/mode declaration rule and the per-invoker presentation rules: desktop browser with a suggested Markdown-viewer extension, remote bounded co"
