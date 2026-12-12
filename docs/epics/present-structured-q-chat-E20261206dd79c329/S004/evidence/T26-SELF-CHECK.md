# S004 T26 — final critical self-check and qualification

Epic impact: S001 supplied the fixed wire dialect, independent component budgets and atomic group outcomes. S002 supplied the accessible tabbed widget, persisted drafts, IME/local editing and independent permission/approval routes. S003 supplied physical session authority, atomic publication, committed row-prefix validation, storage-home selection, wrappers and retention. S004 reuses those surfaces and deliberately extends the protected queue to schema 4 and canonical Q&A state to v2 under approved HLD revision 6. Original S001/S002/S003 qualifications remain historical; the affected implementations and their cases were requalified on the final frozen sources.

## Disposition and scope

The final **local** qualification passed. The registered T26 verdict and subsequent explicit human BUILD approval remain authoritative; this report grants neither approval nor production activation.

- Final run: `2e017c7e-b5de-41a8-ba83-9a614ac7f729`.
- **1,487 / 1,487 tests**, 117 affected files; zero failures, skips, cancellations, TODOs or incomplete coverage.
- All 126 previously mapped cases across S001–S004 T1–T25 are present. Every literal current top-level case is checked against actual TAP output.
- Separate audit verifies every original predecessor case title against its hashed historical log: **1,055 distinct file/title identities**, no missing cases or per-file count reductions. The original 20/29/45-file suites have current totals 780/968/1,058 versus historical 779/967/1,055.
- 524 explicit source hashes and the broader canonical input fingerprint match before/after; nine approved HLD/LLD/PLAN bindings match before/after. The separately verified approved DEF is retained in `T26/upstream-def.json`.
- Canonical backend/workspace/native build, extension host/webview compilation and bundle, browser import/CSP boundaries, and actual approved companions passed.
- Node 22.22.1 on Linux/ext4. Tests use the existing owned canonical coordinator, serial native providers and isolated evidence directories. Only legacy `chat-panel.test.ts` retains forced exit; all other files finish naturally. Coordinator cleanup confirms closure.

Primary proof: [qualification.json](T26/run-2e017c7e-b5de-41a8-ba83-9a614ac7f729/qualification.json). Additional audit: [post-qualification-audit.json](T26/post-qualification-audit.json). The source/build driver, extension build logs, copied coordinator logs, receipts and screenshots are retained under `T26/`; [evidence-index.json](T26/evidence-index.json) hashes the retained files.

## Acceptance coverage

| Acceptance criterion | Checks and retained witnesses |
| --- | --- |
| ac1: ordinary messages queue without overlap/draft loss | Protected producer and queue gates, FIFO/ordinary eligibility, duplicate/stale host actions, retained overlays/IME, native queued correction before resolution and after reattach. |
| ac2: one originating outcome before queued chat | Unique logical delivery, separate attempt receipts, ordered outbox reconciliation, Submit/Reject/Cancel across all three real CLIs, exact native input receipts and original native session IDs, a second group with the first terminal hash unchanged. |
| ac3: retain outcome and surface uncertainty through interruptions | Native execution/publication crash witnesses; process/group closure and stale callback races; explicit Stop/status/retry/skip/restart/cancel/source recovery; transfer custody and retention races; browser failure, reconnect and delayed-write states. No automatic blind resend. |
| ac4: provider behavior preserves independent authority | Actual serial Claude/Codex/Vibe matrices and independent permission probes; host tests for discriminated Q&A, permission and workflow channels. No Q&A-sent permission decisions. Native denial does not establish host Deny consumption after a CLI has already ended its turn. |

## Task-by-task review coverage

| Tasks | Reviewed invariants and final checks |
| --- | --- |
| T1–T4 | Fixed dialect, strict v1/v2 readers, independent byte limits, component validation, migration and durable publication; generic wrapper/retention preservation of immutable outcomes and audit. |
| T5–T8 | Protected schema-4 cold cutover, continuous queue reservation, fresh generation/fences, unique outcome/reconciliation, actual owner/process proofs and conservative refusal of unknown lifetime. |
| T9–T11 | Explicit recovery choices and accepted-outcome immutability; staged producer admission only after real native terminal/closure; serialized native delivery and ordinary correction order. |
| T12–T13 | Transfer only selected never-started ordinary rows, transaction reconciliation, independent destination chat and attachment custody. Running work and the original outcome stay with the source. |
| T14–T16 | Targeted host commands/status, accessible icon controls and selected-row transfer UI, stale view/focus/IME behavior, and cross-story independent authority. |
| T17 | 179 actual execution-boundary witnesses: 163 process-loss cases and 16 I/O exceptions; separate owner/stale callback races. Native receiver stand-ins here are not vendor CLI proof. |
| T18 | 59 transfer-boundary witnesses: 37 process-loss cases and 22 I/O exceptions; four retention races, independent destination and attachment copies. |
| T19 | 29 browser failure-state cases plus two delayed native-operation witnesses, including at least 2.4 seconds of held work with local edits retained and no false Saved state. |
| T20 | Fixture/native evidence separation, exclusive serial admission, actual owned lifetime receipts, namespace reaping, blocked negatives and timeout ownership. Closed missing-Q&A turns fail promptly, including after an earlier completed group. |
| T21–T23 | Complete frozen-source real CLI matrices and separate probes, as detailed below. |
| T24 | Unprofiled maximum-size canonical-v2 reference latency with real head rewrite/fsync/directory sync, protected SQLite lookups and recovery status gestures; predecessor performance suites also pass. |
| T25 | Host-only default-disabled authoring, no active qualification catalog/loader, exact source/runtime/config/permission qualification boundary, native queue/file/producer proof and fresh spawn checks. Newly chained groups also require readiness. Recovery remains independent. |
| T26 | Approved-source/actual-companion rendering, complete affected/predecessor/native coverage, frozen source/upstream integrity, full critical review, durable evidence and human BUILD handoff. |

## Native qualification

| Provider | Actual CLI | Launches / verified closures |
| --- | --- | --- |
| Claude | 2.1.345 | 31 / 31 |
| Codex | 0.174.0, gpt-6.1-sol/high | 32 / 32, including separate permission probe |
| Vibe | 3.2.2 | 33 / 33, including separate producer and permission probes |

All three complete Submit/Reject/Cancel records contain exact native input receipts, originating session continuity, queued correction order and second-group preservation. Recovery checks require real live Stop and actual process closure before explicit retry/skip/restart/cancellation. Intentionally stopped/permission-only native records remain explicitly blocked and role-labelled; they are not promoted as positive outcome records. Native artifacts, source bytes and relevant configuration hashes are checked per launch; interpreted Vibe runtime package content is also bound. No global MCP/configuration mutation was performed by the harness. There are 96 verified native closures and 16 successful namespace completion reports (`waitpid` ECHILD, root exit 0) for the final run.

## Performance result and margin

The final unprofiled document is **1,428,844 bytes**, with 100 historical records, 100 recovery events, 32 questions/options and independently maximum-sized components. Measurement uses 100 edits and 40 tab changes after declared warmup; all 140 matched acknowledgements and 20 recovery-status gestures are retained.

| Metric | Final nearest-rank p95 | Budget |
| --- | ---: | ---: |
| Trusted input to second distinct frame | 31.20 ms | 100 ms |
| Trusted tab click to second distinct frame | 38.30 ms | 150 ms |
| Actual durable mutation start to browser acknowledgement | 437.99 ms | 500 ms |
| Complete host arrival to browser acknowledgement | **498.05 ms** | **500 ms** |

The complete-host margin is only **1.95 ms**. Earlier same-source targeted run `048afb71-56aa-4ba3-b463-7dad583e2367` observed 516.31 ms and remains failed. This qualification is a passing reference-machine snapshot, not a stable cross-run or universal-hardware SLA. No samples were excluded and no budget, authority or durability check was relaxed. CPU-profiled runs are marked diagnostic and excluded from release qualification.

## Findings and fixes

### CR1 — Shared Mermaid viewer reused a processed SVG across theme changes, leaving dark-theme sequence label colors on a light surface; source pane also read transformed SVG content.

Disposition: fixed. Capture authored source before first render, serialize redraws, reset Mermaid processed marker/text per redraw, preserve pan/zoom, expose source safely, and mark completed render theme. Regenerated S004 companions from unchanged approved definitions/header.

Evidence: 213/213 theme/companion checks in f4990c7b-f9b4-4522-9e5a-4b3bcb9fa9e2 including real Chrome computed light/dark text fill; inspected corrected sequence screenshot.

### CR2 — Readiness had a second admission boundary: a delivery continuation may emit a new question group.

Disposition: fixed in T25. New chained groups consult authoring readiness after continuous protected reservation; denied candidates preserve actual staging/closure/gate while original delivery remains completed.

Evidence: Registered T25 all checks passed; independent native dispatcher regression covers disabled chain and safe discard.

### CR3 — The new unqualified-producer test removed its files while a retained producer lease correctly kept the recovery drain alive.

Disposition: fixed in T25 test. Explicitly cancel the staged source after positive no-child proof before teardown; refuse scheduling ordinary polls after disposal while retaining actual accepted recovery.

Evidence: Final 109/109 T25 canonical tests finish naturally; diagnostic interruptions remain incomplete with confirmed supervisor cleanup.

### CR4 — Repeated pure head/record validation dominated CPU and some latency runs exceeded500ms.

Disposition: fixed; qualify on frozen source. Bounded exact-current-text head facts and descriptor-safe canonical record facts. Read real head and keep envelope/committed-row/root/owner/CAS/fsync/native proofs fresh. Scope/reader/identity separated; aggregate duplicate/audit checks always run. Native surrogate scan keeps exact Unicode pair validation.

Evidence: Profile diagnostics inspection about23s->4.7s; final unprofiled release candidate437.99mutation/498.05fullHost. Unicode, tamper, accessor, copy, scope, reader, duplicates, crash and publication tests rerun.

### CR5 — Malformed six-backtick Vibe output stayed inert, but the harness waited the observer deadline despite a completed, retired native turn.

Disposition: fixed in test harness. Clarify exact3-backtick prompt and scope no-fence instruction to the later ACK. Missing pending question fails after actual native terminal/process closure plus lease/row retirement, including after an earlier completed group. Strict decoder unchanged.

Evidence: Native harness negatives and completed-then-no-QA regression pass. Original first-full malformed attempt retained as failed.

### CR6 — Record cache hit normalized terminal field order differently from a miss, changing serialized preserved terminal bytes.

Disposition: fixed. Reconstruct existing shallow wrapper/draft/terminal order on hit, reusing only newly parsed private snapshot data; no redundant large deep copy. Added cached/uncached serialization equality regression.

Evidence: Full native second-group assertions and original terminal hash checks; native harness regression pass.

### CR7 — Headless Chrome occasionally invoked successive rAF callbacks with identical frame timestamp.

Disposition: fixed in timing probe. Wait for a distinct second real frame timestamp. Keep original event start; all repeated-callback elapsed time stays in measurement. No discarded samples or relaxed p95.

Evidence: Trusted frames and minimum sample assertions pass in final unprofiled latency run.

## Detailed source checks

- Validation reuse contains only deterministic data facts. Exact current head text, scope, reader and identity separate entries. Optional cache bounds do not impose a new accepted-session size limit. Every operation still reads the actual head; protected envelope, committed row prefix, root/write admission, ownership, queue/control state, CAS and file durability remain fresh.
- Record reuse validates a descriptor-safe snapshot, never invokes input getters/toJSON, preserves uncached serialization order and returns independent data. Current malformed data, wrong request hash, hidden/accessor properties, changed scope/reader and aggregate duplicate/audit conflicts still fail. Native Unicode scanning bypasses the JS pair loop only when there are no surrogate code units; the exact pair checks remain for all other strings.
- Private host native queue/file/child capabilities cannot be fabricated by webview/model proof labels. No age, missing PID or observer deadline grants runtime authority. The original producer reservation remains protected through candidate admission and chained group checks.
- Outcome identity is logical and immutable; retries use distinct attempts and require explicit recovery. Stop proves closure and cannot itself resend, release an unresolved barrier or assert delivery success. Accepted outcome and queued ordinary work remain serial and source-scoped.
- Transfer copies only selected never-started ordinary rows to independent custody. Its receipts and assets are durable before source disposition; source purge cannot invalidate the destination. It does not move running work or silently rebind a Q&A outcome.
- Browser edits remain immediate and visible while writes/recovery are held. Stale views cannot steal revisions/focus or replace an unsaved overlay with an older acknowledgement. UI status follows actual persisted/controller state.
- The Mermaid rendering defect was fixed in the shared viewer, and existing S004 companions were regenerated from unchanged approved definitions/header. Actual SVG labels, embedded source, UX DOM and both theme fills were checked. Final sequence/light screenshot was inspected; ER/light and UX/dark were also inspected on the same frozen HTML sources. Large diagrams use existing pan/zoom. This is headless Chrome evidence, not an installed VS Code GUI run.

## Approval and operational evidence

The final run verifies HLD revision 6, S004 LLD revision 2 and PLAN revision 1, together with all predecessor LLD/PLAN approvals. Their exact hashes and approval revisions are in the qualification. Approved DEF revision 1 is independently recomputed with the lifecycle implementation. These verifications do not approve the S004 BUILD.

An earlier final attempt `44f7557d-cff3-46c4-80c8-2046145bcc94` received an interruption signal before its 90-minute budget. The sender is not identified. A subsequent retry correctly refused its retained native serial-owner marker and was deliberately stopped. Recovery archived only that exact known owner after matching coordinator closure and namespace PID1 `waitpid` completion, following T20's recorded maintenance precedent. The interrupted Cancel fixture had launched zero native children. This did not introduce a generic stale-PID/age reclaim rule or change production authority. See `T26/interrupted-owner-44f7557d.json` and the copied namespace closure.

Initial first-full run `f815e90c-a42d-4b0e-8a7a-bbcc1eb9e376`, failing targeted iterations, CPU profiles and interrupted runs remain separate diagnostics with their original outcomes. They are never counted as successful final qualification. The first full run exposed the latency miss and an inert malformed Vibe envelope; strict decoding stayed unchanged. Full immutable raw coordinator logs and cleanup journals are retained under `T26/coordinator-runs/`.

## Limits and handoff

- The suite covers the 117 affected files; it is not a claim that every unrelated repository test was run.
- No installed VS Code GUI, physical power-loss, universal-machine latency, native built-in tool allowlist or remote exactly-once delivery claim.
- Native policy denial is distinct from proof of a host-sent Deny being consumed in-turn. Exact qualified runtime/configuration tuples matter; qualification is not interchangeable across arbitrary models or binaries.
- Production authoring remains disabled. No active production catalog/loader, plugin installation, daemon deployment/restart or push is part of this validation. Fresh human S004 BUILD approval and a separately reviewed host activation/install change are required for authoring activation. Existing recovery is not disabled by that authoring policy.
- The final gate uses reported smoke evidence because actual native sessions, browser state and canonical coordinator ownership cannot be reproduced by the daemon's direct per-file test invocation. Its typecheck/verdict remain registered gate results; the local suite is labelled as builder-run evidence.
- Qualification binds the recorded working-tree bytes, including the canonical broad input fingerprint. Unrelated dirty files are not silently included in the T26 commit.

No additional source blocker was identified in this self-check. The narrow performance margin above remains an explicit measurement limitation. Refer to the registered [BUILD](../BUILD.md) for the gate disposition and human approval state.
