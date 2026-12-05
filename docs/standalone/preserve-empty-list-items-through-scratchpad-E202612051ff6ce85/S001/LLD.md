<!-- insrc:artifact LLD-1ff6ce85c7138330-s1 -->

# LLD: STORY-1ff6ce85c7138330-s1 — Preserve empty list items through scratchpad compilation

## Summary

**Epic:** `preserve-empty-list-items-through-scratchpad`
**HLD base run:** `wf-1796474916896-yovc5k`
**HLD effective hash:** `414295efb084...`

Typing '- ' on a new line must create an ordinary empty bullet that stays editable after the two-second pause. This fix recognizes the configured editor's exact empty-paragraph markers inside list items while preserving the existing source-fidelity, independent proof and recovery safeguards. It reuses the current codec and journal formats.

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

**Does not apply**: Standalone bugfix under approved ISSUE-1ff6ce85c7138330, not a later Story of the completed typing epic.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `inspectScratchSyntax`

```typescript
inspectScratchSyntax(markdown: string): ScratchSyntaxInventory
```

**Parameters:**
- `markdown: string` — Exact source bytes inspected by the existing independent grammar.

**Returns:** `ScratchSyntaxInventory` — The existing unsupported/fingerprints/protectedSpans shape; narrowly verified list-owned canonical empty markers no longer count as unsupported html.

**Preconditions:**
- Use the actual parsed source tree with original offsets; no caller-supplied AST or declaration of trust.
- Keep the existing source size, source EOL, configured codec equivalence and original/draft intent checks at their current callers.

**Postconditions:**
- Keep the existing root canonical-empty eligibility unchanged.
- A list-owned marker must be an html leaf whose value and exact source slice are '<br />', ending at newline, CRLF or EOF. Its grammar ancestry is either a direct block child of a listItem owned by a list, or the sole child of a paragraph owned by a listItem owned by a list (including the observed GFM task wrapper). Ownership can be nested or within a quote; HTML merely somewhere under a list is insufficient.
- Additional list-item blocks do not turn inline/mixed HTML into a carrier. Reject mixed paragraph siblings, malformed/multiline/attributed/alternate-spelling tags, HTML outside the admitted ownership positions, and every other unsupported syntax type.
- Keep every admitted marker's exact source fingerprint and protected span; do not erase source evidence. Configured full round-trip, expected-Doc equivalence and browser/native proof still run independently.
- No change to parser/serializer output, schema, list attributes, journal format, SCRATCH_CODEC_VERSION or codec fingerprint. Existing affected journal records remain compatible because their codec/model meaning is unchanged; successful explicit recovery still requires full current proof.
- No entity/relationship/layout or interaction-order changes: grammar list owns one or more listItems; each owns block children; a verified html carrier represents one empty paragraph. Existing pane-to-worker-to-native proof/ack chain and sole journal ownership remain as designed. No new ERD, UX layout mock, sequence or dependency diagram is necessary for this localized grammar invariant correction; use actual runtime screenshots for validation.

## 4. Data model changes

### 4.1 `ScratchSyntaxInventory` — invariant-change

Existing fields and source-bound protection unchanged. unsupported excludes only exact canonical empty-paragraph carriers in the specified independently parsed list-item ownership positions. This adds no stored entity, relationship, protocol field or data migration. Private traversal ancestry may be carried within the existing inspection job and must remain bounded/linear; no per-input document scan is introduced.

**Call sites:**
- `vscode-plugin/src/panels/scratch-markdown.ts`
- `vscode-plugin/src/panels/scratch-markdown-codec.ts`
- `vscode-plugin/src/panels/scratch-compile-engine.ts`
- `vscode-plugin/src/panels/scratch-validation-engine.ts`
- `vscode-plugin/src/panels/scratch-validation-host-worker.ts`

## 5. Error paths

**Error cases**

- **Unsupported, malformed or mixed HTML adjacent to an empty list** (recoverable)
  - Detection: Independent grammar ownership or exact value/source-span/end boundary fails the canonical-marker predicate, or another html node remains unsupported.
  - Response: Keep the existing admission refusal and retained pending journal; do not apply or silently rewrite source.
  - User impact: Only the ordinary verified empty paragraph becomes editable; genuine unsupported markup still uses existing recovery/text-editor handling.
- **Marker is admitted but configured round-trip or intended document disagrees** (recoverable)
  - Detection: Existing semantic, codec.equivalent, protected-source or expected document proof comparison fails.
  - Response: Retain the current full fidelity refusal and recovery. A builder must revise this design if a new codec representation is actually required rather than weakening proof.
  - User impact: No false acknowledgement or source loss.
- **Old native worker paired with the fixed renderer** (recoverable)
  - Detection: Old independent validator rejects the new admitted canonical list carrier or current protocol/source identity does not match.
  - Response: Remain fail-closed with journal retained; deploy the complete packaged editor and proof workers together and reload the window. Do not claim a mixed installation passed qualification.
  - User impact: A stale window may continue reporting the original refusal until a coherent reload; retained work remains recoverable.
- **Corrupt, incompatible, changed-source or failed-IO recovery** (recoverable)
  - Detection: Existing journal identity, codec fingerprint, contiguous-frame, integrity/source checks or IO failure reports fail.
  - Response: Keep current non-destructive retention and explicit recovery-copy behavior; never automatically repair/replay over the canonical note.
  - User impact: User can retain/export text; failed recovery is not a successful source apply.
- **Stale source-bound qualification after the guard changes** (recoverable)
  - Detection: Existing source/runtime byte comparisons differ from the qualified manifests.
  - Response: Rerun affected qualifications on the updated sources and refresh only from authentic results, preserving old evidence. Do not exempt paths or accept previous hashes.
  - User impact: Installation waits for current-source evidence.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| New paragraph then native '-' and space, including a pause while the bullet is empty | After 2000ms silence compile/proof/ack succeeds and the pane remains editable; continue typing and save normally. |
| Numbered, checked/unchecked task, nested or quoted list and loose/multiple-block list-item forms | Only exact grammar-owned empty-paragraph carriers are admitted; list order, checked state, structure and attributes pass unchanged configured intent proof. |
| Root empty paragraphs and a lone empty document | Existing root eligibility and serializer behavior remain unchanged. |
| Inline or mixed '<br />', alternate '<br>', '<br/>', attributes, comments, script, multiline HTML, raw marker outside the allowed owner or custom syntax | Retain strict refusal or existing literal-text handling; no generic HTML allowance. |
| LF/CRLF, end-of-file markers, Unicode neighbors and maximum-size inputs | Exact supported source EOL, offsets, bounds and raw protection hold without introducing an eager document scan. |
| Retained v1 draft or v2 journal created by the earlier codec with an empty list | Same codec fingerprint remains valid; explicit replay/current proof produces an exact recovery copy. No automatic source replacement or record deletion. |

**Invariants to preserve**

- Source grammar and configured round-trip/expected intent remain independent checks; exact marker source fingerprints/protected spans remain present. Grounding: s1 source-admission analyze bundle and direct source reads. [[c6]]
- Journal durability grants no source-application authority. Keep exact sequence/base/native proof and acknowledgement, including superseded drafts/source conflicts. Grounding: s1 import analysis and approved typing compatibility contract. [[c6]]
- Ordinary synchronous input captures bounded steps only; full compilation starts after2000ms silence or an explicit captured action. Fixed footer/caret and recovery ownership remain unchanged. Grounding: s1 completed typing compatibility analysis. [[c6]]
- No schema/parser/serializer/journal/protocol change is required by observed equivalent round trips; keep codec revision/fingerprint and legacy recovery compatible. Grounding: s1 configured-codec diagnostic. [[c7]]

## 6. Test strategy

**Test framework:** `Existing node:test and assert suites through the owned Node22 test coordinator; actual configured Milkdown/ProseMirror codec and existing browser/worker/native private-X11 harnesses. No raw node --test, mocked successful codec or user-desktop input substitutes.`

**Test levels**

- **unit** — ac1/ac2: verify only the exact source-grammar-owned empty-list marker contexts and preserve raw syntax protection.
  - Subjects: `ScratchEmptyListSyntax`
  - Fixtures: `Extend existing scratch-markdown tests for direct listItem markers and sole-html paragraph wrappers under listItem/list, including ordered/task/nested/quoted/loose blocks, LF/CRLF/EOF.`, `Negative contexts: inline/mixed paragraph children, wrong owner, alternate tags/attributes/comments/script/multiline/raw text and unsupported/custom syntax. Assert admitted markers remain in fingerprints/protected spans; original root behavior unchanged.`
- **contract** — ac1/ac2: prove actual configured serialization, parsing and intended document equivalence across every accepted list shape.
  - Subjects: `ScratchEmptyListCodec`
  - Fixtures: `Actual createScratchBackgroundCodec model with an empty list paragraph, preserving actual list attributes; serializer-produced Markdown must pass checkScratchMarkdown and checkScratchMarkdownEdit with exact expected Doc.`, `Run original code first to record a meaningful failure for the exact '- ' empty-list output; retain that result. Never only test a hand-built AST predicate or compare the codec with itself without independent source checks.`
- **integration** — ac3/ac4: use real compiler/browser/native proof and explicit recovery with unchanged codec fingerprint and ownership.
  - Subjects: `ScratchEmptyListRecovery`
  - Fixtures: `Sanitized v1 draft and copied v2 base/frames with the actual old fingerprint and generated empty-list transition; explicit recovery copy succeeds through current proof, canonical source remains unchanged and records remain until exact explicit discard/current cleanup.`, `IO/corrupt/incompatible/source-conflict/old-ack/newer-edit cases retain fail-closed behavior; keep existing 20s action timeout and no full input-path work before2000ms.`
- **live** — ac1/ac3: reproduce the user's actual native typing sequence and keep source/interaction authority intact.
  - Subjects: `ScratchEmptyListTyping`
  - Fixtures: `Existing owned private-display current VSCode harness: new paragraph then trusted '-' text and actual Space key, pause >=2000ms, verify empty-list shape, compile/proof/ack and further typing without a failure. Type/continue/exit/save/Undo/Redo bullet/ordered/task/nested variants and Send/lock/close while empty.`, `Observe real cursor/footer/recovery and no automatic Send/save; record native screenshots, exact source and actor closure. Exercise browser trust-boundary counterparts and one supported floor native pass where existing qualification requires it.`
- **smoke** — ac5: qualify the modified shared source and actual installation bytes with authentic fresh results.
  - Subjects: `ScratchEmptyListQualification`
  - Fixtures: `Run affected complete focused scratchpad/browser/worker suite and the existing native current/floor compatibility, recovery, history/creation/guard/Find and package/rollback provenance audits on frozen updated source. Requalify original1MiB rich/dense20trusted-edit native traces with unchanged150ms render bound; record2000ms idle separately.`, `Refresh active qualifications only from fresh raw results; retain previous records as history. Package from qualification-equivalent build directory, compare exact browser/native-worker bytes and installed files, and require final BUILD human approval before installation. Save source hashes, mappings, logs, screenshots, CPU profiles and cleanup beside LLD.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `ScratchEmptyListSyntax`, `ScratchEmptyListCodec`, `ScratchEmptyListTyping` |
| `ac2` | `ScratchEmptyListSyntax`, `ScratchEmptyListCodec` |
| `ac3` | `ScratchEmptyListTyping`, `ScratchEmptyListRecovery` |
| `ac4` | `ScratchEmptyListRecovery`, `ScratchEmptyListQualification` |
| `ac5` | `ScratchEmptyListQualification` |

## 7. Migration

**State before:** s1 source-admission analysis and configured-codec diagnostics show a valid empty list Doc serialized as exact '<br />' under a listItem, then rejected by the independent root-only HTML exception. The pane retains pending journals on failure; the latest affected draft and six records were copied privately without changing the note. Existing parser/serializer round trips and journal fingerprints are compatible.

**State after:** The same source representation is admitted only for its exact grammar-owned empty paragraph positions. Existing parser/serializer, fingerprints, protocol, codec revision, full intent proof, journal ownership, idle scheduling and explicit native action barriers remain unchanged. Ordinary '- ' typing and explicit recovery of affected old records succeed under current full proof.

**Zero downtime:** no — **Data rewrite:** no

**Steps**

1. Retain the existing private recovery snapshot and approved issue evidence. Add a pre-fix configured-codec/trusted-input failure showing the exact empty-list trigger without copying private note contents into repository fixtures. — ↩ rollbackable
2. Deploy the narrow shared admission policy in a coherent renderer/browser-worker/native-worker package after source-bound qualifications and human BUILD approval. Keep original source/journal files and codec fingerprint; perform no automatic content rewrite. — ↩ rollbackable
3. Reload VSCode only with preserved pending work/recovery copies available, then explicitly recover or inspect copies through the existing UI. Never discard or apply over the canonical note automatically. Verify installed runtime bytes against the freshly qualified package. — ↩ rollbackable
4. On rollback, reinstall the previous package and retain all v1/v2 records and explicit recovery copies. The older guard may refuse empty-list drafts again; offer the text-editor/recovery-copy route without rewriting or deleting data. — ↩ rollbackable

**Backward compat:** No public API, schema, codec serialization, journal fingerprint or stored format changes. Earlier affected records remain readable and require explicit current proof. Mixed old/new renderer/worker combinations may fail closed; package/reload coherently. Retained source markup is not migrated. If build evidence demonstrates that a codec semantic change is actually required, revise this approved design and its compatibility decision before changing a fingerprint.

## 8. Alternatives considered

### 8.1 a1: Recognize exact list-owned empty-paragraph markers — **CHOSEN**

Keep the existing codec and narrowly extend shared source admission for its canonical empty-list shapes.

Treat exact '<br />' source markers as verified empty-paragraph carriers only in the independently parsed list-item positions already emitted and round-tripped by the configured codec. Preserve existing root admission, protected source spans, configured equivalence and independent proof requirements. No data/protocol/model/serializer shape changes.

### 8.2 a2: Replace the codec's empty-list representation

Introduce a different serialized representation and parsing contract for empty list paragraphs.

Change the configured codec contract to express empty list paragraphs without the existing HTML marker, maintaining a proven bijection for list structure and every supported list variant. Define explicit compatibility with existing '<br />' drafts and journal codec fingerprints before using the new representation.

**Rejected because:** Can meet fidelity but adds unnecessary source/model compatibility work beyond the observed guard defect.

### 8.3 a3: Refuse or flush empty list transitions

Prevent compiling an empty list until text is added or the list is exited.

Keep unsupported-marker admission unchanged and restrict the editing/action contract around empty list states, retaining a pending journal until the list can be expressed by already-admitted source.

**Rejected because:** Cannot meet the user's exact trigger and leaves explicit actions dependent on a special editing restriction.

## 9. References

- **[[c1]]** `code` `vscode-plugin/src/panels/scratch-markdown.ts:45-93` — "Independent grammar inventory currently restricts canonical empty markers to eligible root positions and retains exact raw fingerprints/protected spans."
- **[[c2]]** `code` `vscode-plugin/src/panels/scratch-markdown-codec.ts` — "Existing configured schema/parser/serializer and exact document intent are shared with workers."
- **[[c3]]** `prior-artifact` `docs/standalone/preserve-empty-list-items-through-scratchpad-E202612051ff6ce85/ISSUE.md` — "Approved reproduction, diagnosed empty-list marker mismatch and fidelity-preserving fix intent."
- **[[c4]]** `code` `vscode-plugin/src/panels/scratch-editor-webview.ts:349-370` — "Failed validation deactivates editing and preserves pending journals for explicit recovery."
- **[[c5]]** `prior-artifact` `docs/standalone/stabilize-scratchpad-typing-anchor-editor-messages-E202612040c45cf96/S001/LLD.md` — "Existing 2000ms idle schedule, durable pending journals, exact native action/proof/acknowledgement ownership, caret and footer compatibility."
- **[[c6]]** `analyze-bundle` `context.assemble: Source admission and proof consumers; completed analysis from issue diagnosis` — "Graph symbol/import/test passes locate inspectScratchSyntax and ScratchMarkdownValidationJob in scratch-markdown.ts, configured codec and production pane/compiler. The shared admission file has26store"
- **[[c7]]** `doc` `docs/standalone/preserve-empty-list-items-through-scratchpad-E202612051ff6ce85/S001/evidence/diagnosis/configured-list-variants.json` — "Five actual pre-fix configured-codec list shapes round-trip equivalently yet are refused as html; no source or user data was modified."
- **[[c8]]** `step-output` `s4:contract.detail` — "Narrow exact grammar-owned marker admission; no model/parser/serializer/fingerprint/format or relationship changes."
- **[[c9]]** `step-output` `s6:test.strategy` — "Exact trusted '- ' input, configured equivalence and independent negative cases, recovery and frozen-source native/package qualification."
- **[[c10]]** `step-output` `s7:migration.write` — "No data rewrite; coherent package deployment and explicit recovery, with retained records across rollback."
