<!-- insrc:artifact PLAN-1ff6ce85c7138330-s1 -->

# Plan: STORY-1ff6ce85c7138330-s1

## Summary

**Epic:** `preserve-empty-list-items-through-scratchpad`
**LLD run:** `wf-1796474916896-yovc5k`
**LLD effective hash:** `414295efb084...`

Correct the editor's narrow empty-list admission mismatch while preserving the existing codec, recovery records and source-proof chain. Prove the exact new-line '- ' trigger against both original and corrected builds, then validate worker/native behavior and requalify the final frozen sources before presenting the completed BUILD for human approval.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: Standalone bugfix first Story; no previously built Story within this issue scope.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Admit only verified empty-list paragraph markers | M | — | — | unit: ScratchEmptyListSyntax; integration: ScratchEmptyListCodec; integration: ScratchEmptyListTypingBaseline | [[c1]] [[c2]] [[c3]] |
| 2 | **`t2`** Prove empty-list pending ownership and recovery | M | — | `t1` | integration: ScratchEmptyListRecovery; integration: ScratchEmptyListPendingTyping | [[c1]] [[c3]] [[c4]] [[c5]] |
| 3 | **`t3`** Qualify the exact native list typing sequence | M | — | `t2` | live: ScratchEmptyListTyping; live: ScratchEmptyListRecovery | [[c1]] [[c3]] [[c4]] [[c5]] |
| 4 | **`t4`** Requalify updated sources and prepare the BUILD handoff | L | — | `t3` | smoke: ScratchEmptyListQualification | [[c1]] [[c3]] [[c4]] [[c5]] [[c6]] |

### 2.1 TASK-1ff6ce85c7138330-s1-t1 — Admit only verified empty-list paragraph markers

Correct the narrow source-grammar admission mismatch and prove it with independent syntax and actual configured-codec regressions.

**Acceptance checks:**
- Before changing production, retain an immutable private baseline of original product sources/runtime assets and exact hashes. Record real pre-fix configured-codec and bounded trusted '- ' input failures against that baseline; use the same trusted target sequence for the corrected-source green run without reverting the user's worktree. The fixed shared inspection admits exact '<br />' carriers only as grammar-owned listItem blocks or sole-html paragraph wrappers owned by a listItem/list, including required nested/quoted/ordered/task/loose cases and supported LF/CRLF/EOF boundaries.
- Keep existing eligible root behavior, raw fingerprints/protected spans, every configured round-trip and expected-Doc/source-intent check. Reject inline/mixed/malformed/attributed/alternate/multiline/wrong-owner HTML and other unsupported/custom syntax.
- Actual configured codec and independent source admission/proof agree on the intended list/paragraph structure and attributes. No parser/serializer/schema/codec-version/fingerprint/protocol/journal change or vendor patch; bounded inspection runs only where existing full validation already runs.
- Extend existing tests/helpers, keep private user note contents out of repository fixtures, and save source hashes, exact mappings, original red result and passing scoped evidence beside LLD.

### 2.2 TASK-1ff6ce85c7138330-s1-t2 — Prove empty-list pending ownership and recovery

Exercise the corrected representation through actual workers, trusted browser input and explicit v1/v2 recovery while retaining existing timing and source authority.

**Acceptance checks:**
- Real configured compiler/browser/native-proof worker paths accept the exact generated empty-list Doc only after the existing independent proof/adopt/ack chain; source and pending sequence ownership remain exact.
- Exercise trusted new-line '-' then actual Space input and continuous typing with the existing browser harness. No full serializer/parse/intent/proof starts before2000ms silence; explicit Save/Send/lock/history/lifecycle actions retain captured-sequence expedite and the20s barrier without automatic Send or false clean/save.
- Sanitized affected legacy v1 draft and old-fingerprint v2 base/frames produce an exact explicit recovery copy with current proof. Preserve canonical source, journal history and later frames; no automatic apply/discard or fingerprint migration.
- Cover older ack/newer edits, independent origins, concurrent source changes, unsupported markup, corrupt/incompatible records, failed workers and delayed/failed IO with meaningful existing integration fixtures. Keep footer/caret/Find/date and recovery behavior unchanged; retain genuine results and closure.

### 2.3 TASK-1ff6ce85c7138330-s1-t3 — Qualify the exact native list typing sequence

Use the existing owned private-X11 native harness to reproduce ordinary empty-list typing and action/recovery behavior on coherent current and supported-floor runtimes.

**Acceptance checks:**
- On a new paragraph, deliver trusted '-' text followed by the real Space key, pause at least2000ms and verify compile/proof/ack of the empty bullet, continued typing and list exit without the unsupported-markup error. Keep actual timers/source/codec; never substitute script-created input or a mocked successful acknowledgement.
- Cover bullet/numbered/task/nested list editing with exact source and checked/order/structure preservation, Save/Undo/Redo/Send/lock/close while empty and no implicit save/Send. Prove explicit recovery of an affected earlier-fingerprint record without overwriting canonical source.
- Run current native and required floor counterparts on private displays only; unavailable/skipped evidence fails. Capture actual caret/footer/selection screenshots and logs, model/source/asset identities and complete actor cleanup. Reuse established launchers/CDP/actions rather than another test framework.
- Retain authentic failed attempts and fixes under this task, with exact test mappings and source-bound evidence. Do not install into the user's profile or alter their original note/recovery store.

### 2.4 TASK-1ff6ce85c7138330-s1-t4 — Requalify updated sources and prepare the BUILD handoff

Freeze the final corrected product and driver sources, run the full affected compatibility/performance/package qualification, finish critical self-review and prepare the concrete human approval handoff.

**Acceptance checks:**
- Run the complete affected focused Node22 unit/integration/contract/browser/worker cohort and current/floor native lifecycle/authoring/Find/history/dated creation/guard/rollback/package qualifications on final sources. Include all required source-provenance audits; no missing/skipped mapped case or unclosed actor is a pass. The new t3 native results may be reused only when every relevant source/asset/tool identity still exactly matches the final frozen inputs; a mismatch requires rerun. All stale legacy qualifications affected by changed guard or drivers must be rerun; no timestamp-only reuse or hash exemptions.
- Requalify the original1MiB representative rich and dense notes with20trusted edits each and retained CPU/main-thread traces. Keep the original150ms median render bound, zero full input-path work and actual>=2000ms idle deadline; report processing/proof/apply and raw acknowledgement separately. No reduced corpus, fake clock or higher bound.
- Archive previous qualification records and refresh active source/runtime manifests only from authentic new raw results. If any covered product or driver source changes after a run, rerun its affected qualifications. Build the private VSIX from the qualification-equivalent directory and verify exact browser/native proof worker bytes; preserve strict source/hash guards.
- Complete a critical cross-boundary self-review and fix in-scope findings before the final freeze. Save hashes, mappings, logs/profiles/screenshots, cleanup and a concrete BUILD-HANDOFF.md containing current qualification results, implementation identity, limitations and post-approval install/installed-file-verification steps. Submit this current handoff and summary to registered validation; the gate then writes the final BUILD/task verdict.
- After all registered task verdicts pass, present only the concrete BUILD artifact for explicit human approval. User-profile install/reload, publication, note migration, daemon restart and original-note/recovery mutation are outside this task; any authorized installation follows the BUILD approval and verifies installed runtime files.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| ScratchEmptyListSyntax | `t1` |
| ScratchEmptyListCodec | `t1` |
| ScratchEmptyListRecovery | `t2`, `t3` |
| ScratchEmptyListTyping | `t1`, `t2`, `t3` |
| ScratchEmptyListQualification | `t4` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/standalone/preserve-empty-list-items-through-scratchpad-E202612051ff6ce85/S001/LLD.md#3-contract-details` — "Exact grammar-owned empty-list marker admission; independent source/configured proof, existing root eligibility, and unchanged codec/protocol/journal identities."
- **[[c2]]** `prior-artifact` `docs/standalone/preserve-empty-list-items-through-scratchpad-E202612051ff6ce85/S001/LLD.md#4-data-model-changes` — "Existing inventory fields/raw protection remain; only a bounded admission invariant changes and no per-input full scan is introduced."
- **[[c3]]** `prior-artifact` `docs/standalone/preserve-empty-list-items-through-scratchpad-E202612051ff6ce85/S001/LLD.md#5-error-paths` — "Malformed/mixed HTML, mismatched proof, mixed runtimes, corrupt/incompatible/source-conflicting recovery and stale qualifications fail closed; valid list/EOL/old-record edges retain exact ownership."
- **[[c4]]** `prior-artifact` `docs/standalone/preserve-empty-list-items-through-scratchpad-E202612051ff6ce85/S001/LLD.md#6-test-strategy` — "Five named syntax/codec/recovery/typing/qualification subjects include exact trusted input, negatives, native/private-display checks and original full-bound performance/source provenance."
- **[[c5]]** `prior-artifact` `docs/standalone/preserve-empty-list-items-through-scratchpad-E202612051ff6ce85/S001/LLD.md#7-migration` — "Retain pre-fix failure/evidence, qualify coherent runtime packaging, require BUILD approval before user installation, keep explicit recovery and rollback without data rewrite."
- **[[c6]]** `analyze-bundle` `context.assemble: Source admission and proof consumers; completed analysis from issue diagnosis` — "Shared inspection/codec/compiler/browser/native boundaries and existing regression/native harnesses ground a narrow correction followed by cross-boundary source-qualified validation."
