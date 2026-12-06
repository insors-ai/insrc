<!-- insrc:artifact LLD-1ff6ce85c7138330-s1 -->

# LLD: STORY-1ff6ce85c7138330-s1 — Preserve empty list items through scratchpad compilation

## Summary

**Epic:** `preserve-empty-list-items-through-scratchpad`
**HLD base run:** `wf-1796477917771-m8br7i`
**HLD effective hash:** `1fa48e70c3e6...`

Ordinary new-line `- ` typing exposes two defects: the source guard rejects the editor's empty-list marker, and strict document comparison rejects a list-spacing flag that Markdown cannot represent in that shape. This revision admits only the exact marker contexts and canonically compares only those unrepresentable flags. It versions the changed codec semantics and preserves old journals through explicit recovery-only sessions that cannot authorize source edits.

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
10. [References](#10-references)

## 1. Epic impact analysis

**Does not apply**: Same standalone issue-anchored first Story; no prior approved BUILD within this issue scope.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `scratchDocumentIntent`

```typescript
scratchDocumentIntent(document: ProseNode, expectedSchema: Schema): string
```

**Parameters:**
- `document: ProseNode` — Actual immutable editor/replayed Doc; never mutate it for comparison.
- `expectedSchema: Schema` — Actual configured owning schema, not a candidate-supplied substitute.

**Returns:** `string` — Version3 exact semantic projection with narrowly specified unrepresentable metadata canonicalization.

**Errors:**
- `Error` when A node belongs to a foreign configured schema; existing invalid document failures remain failures.

**Preconditions:**
- Every NodeType must belong to expectedSchema; preserve the existing heading-id presentation exception.
- Only a valid boolean spread value can receive the new canonicalization; invalid/missing/foreign data is not coerced into validity.

**Postconditions:**
- For a configured list_item whose entire content is exactly one configured paragraph, compare spread canonically as false. For a configured bullet_list or ordered_list whose entire content is exactly one such list_item, compare its spread canonically as false. Empty or nonempty paragraph text is preserved. These shapes have no representable internal/inter-item blank-line separation; do not generalize based merely on being inside a list.
- For multi-block items and multi-item list containers, preserve spread exactly. Preserve all other attributes including checked/order/label/listType, every node/child count/order, text and marks; no global removal of list attributes or JSON keys.
- The projection is shared consistently with configured equivalence and all renderer/browser/native intent hashes. It runs during existing full idle/explicit proof jobs only; it introduces no per-key full scan or normalization transaction.
- Actual Doc/journal frames/source Markdown are not rewritten. A failed equality on any meaningful field still blocks adoption/application.

### 3.2 `scratchConfiguredCodec`

```typescript
scratchConfiguredCodec(ctx: Ctx): ScratchConfiguredMarkdownCodec
```

**Parameters:**
- `ctx: Ctx` — Existing configured parser/schema/serializer context.

**Returns:** `ScratchConfiguredMarkdownCodec` — Unchanged parse/serialize/schema contract; equivalence uses the same version3 canonical metadata semantics.

**Preconditions:**
- Keep source grammar, source round-trip semantics, raw fingerprints/protected spans, serialized hashes and independent expected-Doc/browser/native checks.

**Postconditions:**
- Keep NodeType identity exact and use one consistent canonical attribute policy for equivalence and intent. Do not replace proof with serialize(parse(candidate)) alone or accept a caller's asserted normalization.
- Retain the narrow source inventory correction: exact `html` leaf value and source slice `<br />`, ending newline/CRLF/EOF, owned directly by a grammar listItem/list or as the sole html child of a paragraph owned by listItem/list. Existing root eligibility is unchanged; mixed/inline/alternate/malformed/attributed/wrong-owner HTML and custom syntax remain unsupported.
- Keep marker fingerprints/protected spans even when admitted. No source-syntax laundering, parser/serializer override, schema/default/list attribute mutation or vendor patch is introduced.

### 3.3 `scratchJournalCodecFingerprint`

```typescript
scratchJournalCodecFingerprint(model: Schema, codecVersion?: 2 | 3): Promise<string>
```

**Parameters:**
- `model: Schema` — Actual current configured schema; schema fingerprint algorithm is unchanged.
- `codecVersion: 2 | 3` _(optional)_ — Defaults to current3; explicit2 computes the single qualified same-schema legacy recovery identity only.

**Returns:** `Promise<string>` — SHA256 of codec revision and actual schema fingerprint using the existing framing.

**Errors:**
- `Error` when Runtime revision request is outside explicitly supported2/3 or configured fingerprint computation fails.

**Preconditions:**
- Advance SCRATCH_CODEC_VERSION from2 to3 because equivalence/intent semantics changed.
- No wildcard legacy digest or trust in a renderer-supplied compatibility catalog.

**Postconditions:**
- Ordinary negotiation/writes/compiler startup/browser/native validation use current3 only.
- The compiler computes exactly one legacy recovery fingerprint from explicit revision2 and its actual unchanged schema. Other schema/revision/future/unknown fingerprints remain unsupported and retained.
- Journal schemaVersion2, stored headers/frames and their exact original fingerprint values remain unchanged; do not relabel or migrate old records.

### 3.4 `ScratchCompileClient`

```typescript
class ScratchCompileClient { readonly ready: Promise<string>; begin(value: ScratchJournalHeader, options?: { recoveryOnly: true }): Promise<void>; mirror(value: ScratchJournalFrame): Promise<void>; recover(checkpoint: ScratchJournalCheckpoint, format?: ScratchRecoveryCopy['format']): Promise<ScratchRecoveryCopy>; }
```

**Parameters:**
- `value: ScratchJournalHeader` — Existing source/epoch/pane/base-bound header for a single compiler session.
- `options: { recoveryOnly: true }` _(optional)_ — Explicit read-only recovery purpose; omitted means ordinary editing.

**Returns:** `ScratchCompileClient` — Existing owned client, with strict session purpose and bounded worker-advertised recovery compatibility.

**Errors:**
- `Error` when Invalid purpose/header/fingerprint/readiness shape, old codec live handshake, stale identity, unreceived prefix, bounds or worker/IO failure; retain pending work.

**Preconditions:**
- Keep ready resolving to the current fingerprint string so ordinary callers retain their current contract.
- Version3 worker readiness must have an exact validated shape: current fingerprint plus at most one distinct legacy recovery fingerprint, each a valid SHA256. Client cannot supply/extend that list.
- Private begin requests carry explicit editing/recovery purpose and begun acknowledgements echo/bind it to the matching request/epoch/sequence. Unknown fields, malformed/downgraded purpose, unknown fingerprints and stale replies are refused.

**Postconditions:**
- Editing begin accepts only current3 fingerprint. Recovery-only begin accepts current or the one computed same-schema revision2 fingerprint; it never enables editing compilation.
- Purpose is immutable within a successful epoch. Mirror replays only identity/sequence/bound-checked data. A recovery-only session may return bounded recovery parts/checksums, but both client and worker reject compile/preferred-Markdown compilation or any application-authorizing path in that session.
- A failed begin or cross-mode reply cannot switch a previous recovery session into editing. Purpose changes require a fresh successful begin with its own verified header and no in-flight jobs; records are retained on any failure. No new public IPC or daemon database access is introduced.

### 3.5 `recoverScratchDurableJournal`

```typescript
recoverScratchDurableJournal(client: ScratchCompileClient, record: { readonly header: ScratchJournalHeader; readonly frames: readonly ScratchJournalFrame[]; readonly durableThroughSeq: number }, format?: ScratchRecoveryCopy['format']): Promise<ScratchRecoveryCopy>
```

**Parameters:**
- `client: ScratchCompileClient` — Fresh owned current compiler, used in explicit recovery-only mode.
- `record: { readonly header: ScratchJournalHeader; readonly frames: readonly ScratchJournalFrame[]; readonly durableThroughSeq: number }` — Discovered, validated original durable record and acknowledged contiguous prefix.
- `format: ScratchRecoveryCopy['format']` _(optional)_ — Existing Markdown/default or explicitly chosen plain-text copy.

**Returns:** `Promise<ScratchRecoveryCopy>` — Bounded explicit copy with exact identity/chunk/checksum validation; never a source-application ticket.

**Errors:**
- `Error` when Missing/noncontiguous/unacknowledged/corrupt prefix, unknown compatibility, mismatched proof or bound/worker failure; preserve source and original records.

**Preconditions:**
- Preserve original header/base digest, frame sequence/Step validation, durable-through prefix, transport limits and recorded ownership. Unknown records remain inert.
- Use the existing recovery UI/copy path; do not read the user's unsent renderer tail or overwrite their canonical note.

**Postconditions:**
- Begin explicitly recovery-only, including for legacy revision2 headers, replay through the actual unchanged schema and apply current3 canonical intent/fidelity semantics for Markdown-copy validation. Plain-text escape and retained formatting record behavior stay explicit.
- Recovery-copy validation occurs in the configured compiler's existing independent source/round-trip/expected-Doc checks; this is not a claim that a copy receives the live browser/native application ticket. Live source changes still require the separate full current3 proof/adopt/native-ack chain.
- Neither Markdown nor plain copy automatically applies/rebases/discards the journal. Legacy sessions/frames cannot be promoted into live source application.

## 4. Data model changes

### 4.1 `ScratchConfiguredMarkdownCodec` — invariant-change

Version3 semantic equivalence/intent canonicalizes only valid spread flags in the precisely defined one-paragraph item and one-item-container shapes. All meaningful spacing flags and all other model/source attributes stay exact; schema and serialization remain unchanged. Keep the narrow canonical empty-list source-marker admission in the existing shared inventory, with constant-size ancestry context and linear full-validation traversal.

**Call sites:**
- `vscode-plugin/src/panels/scratch-markdown-codec.ts`
- `vscode-plugin/src/panels/scratch-markdown-milkdown.ts`
- `vscode-plugin/src/panels/scratch-compile-engine.ts`

### 4.2 `ScratchCompileClient` — field-add

One owned client has one worker and at most one current epoch, whose immutable purpose is editing or recovery. One epoch owns one exact header/Doc and ordered frame prefix. Readiness adds one bounded same-schema legacy recovery identity; begin/begun bind purpose explicitly. Only editing/current3 can compile; recovery2/3 can return copies only. This is private wire/session metadata, not a stored journal/schema/public IPC change.

**Call sites:**
- `vscode-plugin/src/panels/scratch-compile-client.ts`
- `vscode-plugin/src/panels/scratch-compile-engine.ts`
- `vscode-plugin/src/panels/scratch-editor-webview.ts`

### 4.3 `SCRATCH_CODEC_VERSION` — field-modify

Advance semantic revision2→3 in current compiler/validator handshakes and fingerprint computation. Preserve schema fingerprint algorithm and version2 stored data; explicit same-schema2 is a recovery-only compatibility identity, never a current editing identity. A sequence companion will show the changed session-purpose/authority boundary; no ERD or layout mock is needed for unchanged storage relationships and existing recovery UI.

**Call sites:**
- `vscode-plugin/src/panels/scratch-validation-client.ts`
- `vscode-plugin/src/panels/scratch-markdown-codec.ts`
- `vscode-plugin/src/panels/scratch-compile-client.ts`
- `vscode-plugin/src/panels/scratch-compile-engine.ts`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Error paths

**Error cases**

- **An edit changes meaningful list spacing, structure or attributes** (recoverable)
  - Detection: Canonical intent/equivalence still differs on multi-block item or multi-item container spread, any other attribute, node count/order/text/marks or independent source grammar/raw spans.
  - Response: Keep existing proof refusal, source retention and recovery controls; never broaden the canonicalization to make a case pass.
  - User impact: A real content/meaning change cannot be silently accepted as metadata.
- **Malformed or foreign attributes try to use the spread exception** (recoverable)
  - Detection: NodeType is not the actual expected configured type, shape is not exactly eligible or spread is not a valid boolean; current schema/equality/source checks fail.
  - Response: Reject without coercion, default guessing or stripping unrelated fields.
  - User impact: Bad state cannot be laundered by semantic normalization.
- **Inline, wrong-owner or noncanonical HTML accompanies the empty list** (recoverable)
  - Detection: Independent parsed ownership, exact source/value/end-boundary or other unsupported-syntax checks fail.
  - Response: Retain strict unsupported-markup handling and journal; do not apply or silently sanitize source.
  - User impact: Only the verified empty-paragraph source carrier is admitted.
- **A revision2 or recovery-only stream attempts live compilation** (recoverable)
  - Detection: Current3 editing fingerprint/purpose/handshake check fails, or compile/preferred-Markdown operation is requested while the worker's stored purpose is recovery.
  - Response: Both client and worker refuse; no live candidate/proof ticket/adoption/native apply can result. A failed begin or forged acknowledgement cannot change that purpose.
  - User impact: Old recovery records remain readable copies without becoming source authority.
- **Unknown schema/revision, corrupt/gapped/tail data or mixed runtime components** (recoverable)
  - Detection: Header fingerprint is neither current nor the single computed same-schema2 alias in explicit recovery, or exact record/request/reply/sequence/base/codec-version checks fail.
  - Response: Keep records inert and retained; require a coherent current3 package and explicit recovery. Never rewrite old identities, guess compatibility, or retry live work through legacy mode.
  - User impact: Incompatible data stays available for later recovery instead of being deleted or misapplied.
- **IO/worker failure, source conflict, newer typing or stale acknowledgement during flush/recovery** (recoverable)
  - Detection: Existing durable receipt, worker job generation, source/version/digest, immutable candidate or acknowledgement barriers fail.
  - Response: Keep current20s action timeout, journal retention and explicit copy choices. Stop/cancel only owned work; no automatic Send/save/source replacement.
  - User impact: Pending data is preserved and a failed copy is not reported as successful application.
- **Changed inputs invalidate qualification or the prior PLAN** (recoverable)
  - Detection: Source/assets/fingerprint manifests or LLD base revision differ.
  - Response: Revise/reapprove the PLAN after this LLD approval; rerun affected real qualification with new hashes/codec identities. Archive old evidence and the failed guard-only attempt; no exemptions.
  - User impact: The user reviews the actual broader correction and receives only a validated coherent installation.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Actual trusted new paragraph, '-' and Space; pause, continue and exit an empty bullet | Canonical marker and unrepresentable item spread both validate without mutating the live Doc. Current3 compile/proof/ack succeeds after2000ms silence; later input/history/actions stay safe. |
| One valid paragraph in an item, or one such item in a bullet/ordered container, with spread true/false | Only these boolean flags compare canonically false; paragraph content/marks, checked/order/label/listType and all other data remain exact. |
| A multi-block item or multi-item container, including loose lists and task/nested/quoted cases | Meaningful spread is exact; independent Markdown source semantics and raw syntax protection stay unchanged. Eligible child item flags do not authorize changing a parent's meaningful looseness. |
| Revision2 same-schema acknowledged journal, current3 journal and original v1 full draft | Keep original bytes/identities. Use explicit read-only2/3 journal replay/current copy validation or the existing v1 recovery path. Never autoapply a recovered copy or erase the original. |
| LF/CRLF/EOF markers, empty root/lone document, maximum note/frame bounds and unknown fields | Keep original root behavior, source EOL, all transport/byte/step/depth/copy limits and strict field validation. Use constant-sized traversal ancestry; no new input-path full scan. |

**Invariants to preserve**

- The actual configured schema, all text/marks/structure and every meaningful attribute remain exact. Only the two declared unrepresentable spread shapes join the existing heading-id projection exception; source grammar and raw spans remain independent. [[c6]]
- A semantic identity change is versioned rather than presented as codec2. Old schemaVersion2 record bytes are never rewritten; only a computed same-schema revision2 recovery alias is permitted, with no live compile authority. [[c6]]
- Durability is not source authority. Keep single owned epoch/Doc, contiguous frames, exact source/candidate identities and current native proof/adopt/ack barriers; explicit recovery returns copies only. [[c6]]
- Keep actual2000ms trailing scheduling, bounded step capture, footer/caret/Find behavior and20s explicit-action barrier. Semantic comparison stays in existing full idle/explicit jobs, not per-key normalization. [[c5]]

## 7. Test strategy

**Test framework:** `Existing node:test/assert suites through the owned Node22 coordinator, actual configured editor/codec and existing real browser/worker/native private-display harnesses. Use managed temp allocation/leases for new test work where the current environment requires them; no raw test sweep, mocked successful proof or active user-desktop input.`

**Test levels**

- **unit** — ac1/ac2: retain narrow source admission and protect every meaningful field in canonical comparison.
  - Subjects: `ScratchEmptyListSyntax`, `ScratchListCanonicalIntent`
  - Fixtures: `Reuse original exact-marker positive/negative inventory corpus with constant-size grammar ancestry and unchanged raw fingerprints. Root, EOF/EOL, inline/mixed/alternate/malformed/wrong-owner/custom syntax cases remain strict.`, `Actual configured Docs differ only on eligible boolean item/container spread: canonical equivalence and hashes agree. Invalid/nonboolean/foreign data is never coerced. Differences in multi-block item/multi-item container spread, text, marks, node count/order, checked/order/label/listType and unrelated attrs fail. Test equality/projection consistency in both argument orders and idempotence, retaining the existing heading-id exception only.`
- **contract** — ac1/ac2: prove real output, source semantics and exact canonical intended Doc across list variants.
  - Subjects: `ScratchEmptyListCodec`
  - Fixtures: `Keep immutable original source/runtime archives and meaningful pre-fix codec/trusted-input failures. Run identical actual input against the corrected runtime; a constructed Doc success is insufficient.`, `Bullet/numbered/task/nested/quoted/loose/multi-block, empty/nonempty one-paragraph, multiple items, continuing/exiting lists, LF/CRLF and full-bound cases. All parser/serializer/source grammar/raw-span checks remain real; don't normalize the source AST or ignore all attrs to obtain green.`
- **integration** — ac3/ac4: versioned purpose and old-journal compatibility remain incapable of authorizing source application.
  - Subjects: `ScratchEmptyListRecovery`, `ScratchRecoveryOnlyCodecCompatibility`
  - Fixtures: `Fresh current3 owned workers: current fingerprint distinct from actual historical2, actual unchanged schema fingerprint and one computed legacy2 alias. Reuse sanitized old2 base/frames/acknowledged prefix and v1 drafts; preserve original identity/bytes and produce exact explicit Markdown/plain copies as applicable.`, `Normal editing rejects old2/unknown/future/different-schema fingerprints. Client and worker both reject compile/preferred-Markdown jobs in recovery mode; wrong/downgraded purpose, forged/stale begun, failed reset, unknown readiness fields and unsupported alias counts fail closed. Require new successful current editing begin to leave recovery mode; old frames cannot cross the new identity.`, `Actual compiler/browser/native validation all compute current3 canonical intent. Keep held older ack/newer input, corrupt/gapped/unreceived tail, IO/worker failure, concurrent source and immutable candidate cases; no record rewrite, automatic migration/apply/rebase/discard or false live ticket.`
- **live** — ac1/ac3/ac4: the user's exact trusted typing path, all action barriers and explicit recovery work in coherent native runtimes.
  - Subjects: `ScratchEmptyListTyping`
  - Fixtures: `Existing private-X11 current/floor host: new paragraph then trusted '-' text and actual Space key, pause at least2000ms, verify exact current3 proof/ack with no error, then continue/exit/Save/Undo/Redo/Send/lock/close and actual old2-journal recovery copy.`, `Real settled Doc and reparsed canonical intent must agree; preserve raw Doc/text/attrs except the declared comparison policy, cursor/footer/Find/date behavior, no full per-key work and no automatic Save/Send. Retain real events, source/model snapshots, screenshots, full logs and actor closure. No OS IME/other-platform claim.`
- **smoke** — ac5: updated sources, compatibility identities and package bytes are genuinely requalified before BUILD approval/install.
  - Subjects: `ScratchEmptyListQualification`
  - Fixtures: `Complete affected focused codec/source/worker/browser/protocol/recovery suites, current/floor native compatibility/lifecycle/Find/history/dated/package/rollback and required provenance audits. Preserve historical records; refresh active manifests only from authentic fresh runs on frozen new sources/codec3.`, `Original1MiB rich/dense notes with20trusted edits and40profiles total, unchanged150ms median render bound, actual2000ms idle separated from processing/ack. Any changed covered source/runtime/driver invalidates its prior qualification; exact matching final-source evidence can be reused without unnecessary duplicate runs.`, `Package a coherent current3 renderer/browser/native/compiler set from the qualification-equivalent directory, verify exact runtime/worker hashes. Prepare current BUILD-HANDOFF before registered final validation, critical self-check and human BUILD approval; user install and installed-byte verification follow approval. No source-hash, version or rendering-bound exemptions.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `ScratchEmptyListSyntax`, `ScratchListCanonicalIntent`, `ScratchEmptyListCodec`, `ScratchEmptyListTyping` |
| `ac2` | `ScratchEmptyListSyntax`, `ScratchListCanonicalIntent`, `ScratchEmptyListCodec` |
| `ac3` | `ScratchEmptyListTyping`, `ScratchRecoveryOnlyCodecCompatibility` |
| `ac4` | `ScratchEmptyListRecovery`, `ScratchRecoveryOnlyCodecCompatibility` |
| `ac5` | `ScratchEmptyListQualification` |

## 8. Migration

**State before:** s1 analysis and preserved t1 evidence show codec2's source guard rejects canonical empty-list markers, and a guard-only correction still fails real settled input because list_item.spread:true reparses false. Constructed-codec examples missed this default mismatch. Normal compiler begin/recovery currently both require the same current fingerprint. Original production guard is restored; the original v1/v2 recovery records and private copy are untouched. [[c3]] [[c6]]

**State after:** Codec3 admits only exact list-owned empty markers and compares only the two declared unrepresentable boolean spread shapes canonically; all meaningful fields and source checks stay exact. Live Doc/schema/serialization and journal schemaVersion2 are unchanged. Current3 editing/proof identities are separate from explicit recovery-only current3 or same-schema legacy2 replay/copy. [[c6]] [[c8]]

**Zero downtime:** no — **Data rewrite:** no

**Steps**

1. Archive approved LLD/PLAN revision1 and all genuine failed baseline/guard-only evidence. Present this revised LLD and then regenerate/reapprove its PLAN before implementing the broader semantic/protocol correction. Preserve immutable source/runtime baselines and the user's note/recovery copies. — ↩ rollbackable
2. Implement current3 canonical intent/equivalence and narrow marker admission together with the strictly purpose-bound recovery-only legacy2 path. Keep parser/serializer/schema/data bytes unchanged; current writes use3 and only explicit copy recovery can consume known same-schema2. Qualify rejection and cross-mode tests before enabling deployment. — ↩ rollbackable
3. Run source-frozen unit/browser/worker/native current/floor, full-bound timing, package/rollback and provenance qualification on the updated coherent3 runtime. Refresh active manifests from authentic results only, preserve old records and prepare current BUILD handoff for human approval. No hash/version exemptions. — ↩ rollbackable
4. After human BUILD approval and installation authorization, verify the complete installed current3 runtime/worker bytes. Before any reload, preserve current pending text/durable records and explicit copies. Reopen under3 and offer explicit recovery of old2 records; never autoapply, rebase, migrate or discard the user's note/journal. — ↩ rollbackable
5. On code rollback, keep all2/3 journals and recovery copies intact. The older2 runtime may refuse3 fingerprints and may reproduce the list error; it must leave3 data inert rather than reinterpret it. Restore a qualified3 runtime for those copies/recovery. No uninstall/delete of journals is part of rollback. — ↩ rollbackable

**Backward compat:** Private runtime/semantic revision changes2→3; no public IPC, parser/schema/source encoding or stored journal format change. Current3 normally rejects2 handshakes and live headers. The one same-schema2 fingerprint is an explicit recovery-only allowlist entry computed by the owned current worker, not a wildcard or caller override. Existing v1 full drafts keep their explicit recovery path. Unknown/future/different-schema records stay retained; mixed components fail closed. Old2 cannot promise to recover3 journals, so preserve them and use3 to recover after rollback. Do not pretend this is still the earlier no-semantic-change guard fix.

## 9. Alternatives considered

### 9.1 a1: Version a narrowly canonical semantic comparison — **CHOSEN**

Recognize canonical list markers and only unrepresentable spread metadata, with a new semantic revision and recovery-only legacy support.

Keep actual source serialization, schema and live Doc untouched. Define the same narrow canonical attribute projection for configured equivalence and intent hashing: valid boolean spread on a list_item with exactly one paragraph is semantically canonical false; valid boolean spread on a bullet/ordered list with exactly one such item is likewise canonical false. Preserve every other attribute and every meaningful multi-block/multi-item spread value. Retain all independent source checks. Advance codec semantics2→3 and allow a genuine same-schema revision2 fingerprint only in explicit recovery-only compiler sessions, never live compilation/application.

### 9.2 a2: Canonicalize list creation and adapt old recovery models

Change list creation to generate source-round-trippable spread flags, while retaining exact current proof.

Shape new editor list transitions so their defaults agree with parsed Markdown, and supply a separately governed recovery adaptation for existing frames with incompatible flags. Preserve source bytes and all meaningful list state, while keeping the old exact intent comparison for newly generated Docs.

**Rejected because:** Potentially valid but changes actual input transactions and still requires old-record adaptation; larger surface for the same user value.

### 9.3 a3: Keep the approved guard-only correction

Admit list-owned markers while leaving metadata comparison and codec identity unchanged.

Apply only the previously approved root/list HTML-carrier admission correction, and preserve the unchanged exact attribute comparison and current journal fingerprint.

**Rejected because:** Already falsified by the required real input sequence, despite passing three constructed/syntax checks.

## 10. References

- **[[c1]]** `code` `vscode-plugin/src/panels/scratch-markdown.ts`
- **[[c2]]** `code` `vscode-plugin/src/panels/scratch-markdown-codec.ts`
- **[[c3]]** `doc` `docs/standalone/preserve-empty-list-items-through-scratchpad-E202612051ff6ce85/S001/build-evidence/t1/halted.json`
- **[[c4]]** `code` `vscode-plugin/src/panels/scratch-compile-client.ts`
- **[[c5]]** `prior-artifact` `docs/standalone/stabilize-scratchpad-typing-anchor-editor-messages-E202612040c45cf96/S001/LLD.md`
- **[[c6]]** `analyze-bundle` `s1.analyzeBundles: existing semantic-intent/equivalence, fingerprint and explicit recovery boundaries`
- **[[c7]]** `doc` `docs/standalone/preserve-empty-list-items-through-scratchpad-E202612051ff6ce85/S001/evidence/diagnosis/spread-revision-evidence.json`
- **[[c8]]** `step-output` `s4: revised semantic and session-purpose contracts`
- **[[c9]]** `prior-artifact` `docs/standalone/preserve-empty-list-items-through-scratchpad-E202612051ff6ce85/S001/evidence/diagnosis/approved-revision1/LLD.md`
- **[[c10]]** `prior-artifact` `docs/standalone/preserve-empty-list-items-through-scratchpad-E202612051ff6ce85/ISSUE.md`
- **[[c11]]** `code` `vscode-plugin/src/panels/scratch-compile-engine.ts`
