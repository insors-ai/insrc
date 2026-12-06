> Superseded for approval: the user requested a recovery UX correction after this qualification. The prior archive and evidence are retained in history. A replacement runtime/package is being qualified; do not install the previously presented archive for this correction.

# BUILD handoff — empty-list typing and retained-journal recovery

Story: `1ff6ce85c7138330/s1`. Approved LLD revision 2 and PLAN revision 2.

Typing Enter, `-` and Space now produces a verified empty list item without the unsupported-markup failure. The fix admits the exact list-owned `<br />` carrier and compares only list-spacing flags that Markdown cannot represent in the specified shape. Codec semantics advance to revision 3. Original same-schema codec 2 journals remain available through explicit copy-only recovery.

The initial handoff was prepared **before** registered final Task 7 validation. Tasks 1–6 have passed their registered validations. BUILD presentation has succeeded and the explicit human approval/install request has now been delivered through the chat question tool (accepted=true); the human decision remains pending. Final Task 7 revalidation is running, and its pass can only be written by the registered gate. Installation and installed-byte verification follow both the final pass and explicit human approval.

## Critical self-review

The final source review found no additional blocking implementation gaps. Checks covered the full approved contract and the changes added while qualifying it:

| Area | Check and evidence |
| --- | --- |
| Exact source grammar | Marker admission requires the exact HTML leaf value/source `<br />`, the specified newline/CRLF/EOF boundary and actual list ownership. Existing root eligibility is preserved. Inline/mixed/alternate/attributed/wrong-owner HTML remains denied. Fingerprints and protected raw spans remain present. Focused and final regression suites exercise positive and negative cases. |
| Semantic comparison | One configured paragraph in a list item, and one such item in a list container, receive only valid boolean `spread` canonicalization. Multi-block/item spacing and every other attribute, text, mark, child/order and type remain exact. The shared projection serves both intent and codec equivalence. Actual Docs, Steps, Markdown and schema defaults are unchanged. |
| Codec identities | Current negotiation uses revision 3. The configured worker computes one same-schema revision 2 identity; unknown schemas/revisions are retained and refused. Stored version 2 journal headers/frames are not relabeled. |
| Purpose and protocol | Begin/begun bind request, epoch, sequence and editing/recovery purpose. Both endpoints reject live compilation in recovery mode; failed begins cannot promote it. Sparse/malformed readiness arrays, stale/downgraded replies and invalid headers fail closed. Replayed Steps and copy chunks/checksums retain existing bounds and ownership checks. |
| Old data and copies | Real sanitized codec 2 frames and an actual trusted-input codec 3 prefix reopen through the real store/configured worker. Current/floor tests verify explicit exact copies, source retention and byte-identical original records. The added current → older → current renderer scenario verifies those same properties through mixed-runtime refusal and orderly shutdown. |
| Source authority | Recovery produces a copy, with no live candidate/adoption ticket. Live source changes still require independent browser/native proof and acknowledgement. Original source and journal bytes remain unchanged until an independently authorized edit. |
| Typing and close | Changed-step mirroring does not add per-key Markdown serialization, intent derivation or full-document proof. Actual 2000 ms idle scheduling and explicit action barriers remain. Orderly shutdown now awaits controller/durable cleanup after renderer acknowledgement, retaining the bridge until that drain completes. The held-cleanup regression and current/floor lifecycle matrix cover this ordering. |
| Dated model | Discovery stops after decisive opt-in, while the complete second pass still checks every entry and malformed tail. Cancellation/yield behavior and the original projection/render limits are unchanged. |
| Package and consumers | The exact private VSIX, all four browser assets, archived CJS host worker and 1,212 recorded dependency inputs are verified. Native raw-worker bytes are separately recorded. No public daemon IPC contract, persistent journal schema or JetBrains integration changed. |
| Design and UI | The approved sequence companion's source and participant/message table match the final purpose/authority boundary. No storage ERD or new layout mock is needed. The retained native UI screenshot was inspected; native caret/footer/scroll, Save/history/Send/lock/close assertions also pass. Fresh sequence-diagram rendering could not be checked because the browser access host was unavailable. |

## Findings fixed during this build

- Actual configured typing exposed both the raw-marker denial and a nonrepresentable list-spacing mismatch. Original and guard-only failures remain retained under Task 1.
- Registered Task 2 validation found a sparse readiness-array acceptance gap; strict index/density/shape checks now reject it.
- Registered Task 3 validation exposed acknowledgement preceding durable cleanup; orderly shutdown now drains the controller before detach, with a deterministic regression.
- Frozen regression qualification found redundant dated discovery work and an obsolete negative expectation for the newly supported marker. The algorithm and expectation were corrected without relaxing bounds or dropping other negative guards.
- Minimum-version authoring observed unlink/list refresh before the final deletion UI response and overlapped the next sequential scenario. The fixture now awaits the actual final deletion acknowledgement; complete cohorts were rerun after that driver change.
- Registered Task 6 validation correctly rejected separate full-draft rollback and current-only journal recovery as insufficient coupled proof. Fresh current/floor tests now exercise both pending-journal versions through the complete renderer cycle. The first diagnostic's blanket expectation that every older-source open must fail was corrected to test the unsupported operation: source opening for codec 2, explicit journal reconstruction for compatible codec 3 source.

Failed verdicts, original diagnostics, freezes and raw logs remain available. No failed run was relabeled successful.

## Final qualification

| Evidence | Result |
| --- | --- |
| Offline regression `077933b2-462b-4bc5-83f3-91ae5297d94c` | 414/414 tests in 95 files; zero failures/skips. |
| Current native `00b5b649-eb74-43f1-9492-4a604215e3f0` | 10/10 tests in seven files, including fresh empty-list tests on both native versions. |
| Minimum native `b4aaead4-ce42-46f9-b884-929f0e098cf7` | 5/5 tests in three files. Both complete cohorts cover all 15 lifecycle roles. |
| Provenance audits `1a859355-4234-49c3-91a9-9bf927f33853` | 4/4 unchanged audits. |
| Dedicated typing `852840b2-5cc4-4547-8816-81aaed33f63e` | 3/3 rich/dense/UI roles; original 1 MiB corpora, 20 trusted edits each, 40 retained renderer CPU profiles. |
| Coupled journal rollback `efce1d7d-b760-4faa-b17a-43b30c5c523f` | 2/2 current/floor cases; both codec versions retain exact originals and recover exact explicit copies after restore. |
| Typechecks | Registered backend checks and explicit `npx tsc --noEmit -p vscode-plugin/tsconfig.json` pass. |

All listed coordinator runs have confirmed owned-process closure. Native tests use private displays and isolated profiles. The registered gates typechecked and independently assessed the retained evidence; native/live/smoke tests are correctly recorded as **builder-reported**, rather than claimed to have been rerun by the gate. No automated design/code-review endpoint was invoked.

### Timing

Dedicated rich/dense median render is **106.45 ms / 72.45 ms**, satisfying the unchanged 150 ms limit. Their processing p95 is separately **1718.5 ms / 1134.6 ms** after the actual 2000 ms pause. The profiled rich result does not establish a universal 1.4-second processing maximum. The previous story's corresponding profiled observations were 1759.8/1120.6 ms; that comparison is descriptive, not reused proof.

The separate original Task 5 performance checks passed their own limits: current median render 129.4 ms and processing p95 951.4 ms; minimum median render 132.1 ms and processing p95 1043.4 ms. Raw acknowledgement p95 includes deliberate silence: 2985.1/3081.2 ms. Rendering, deliberate silence, processing and acknowledgement are not conflated.

## Exact source and package identity

[Final source manifest](build-evidence/t7/final-source-manifest.json) covers every current panel source and verifies 407 exact inputs: 402 unchanged frozen product/previous-driver inputs, three newly qualified rollback-test inputs, one handoff-audit test and one independently pinned unchanged vendor manifest. The original aggregate freeze remains unmodified. The vendor hash is enforced by the frozen build verifier and actual before/after native/VSIX bundle receipts.

[Task 5 qualification](build-evidence/t5/qualification.json), [Task 6 qualification](build-evidence/t6/qualification.json) and their registered verdicts bind the genuine results. Added rollback-test inputs have fresh measured hashes; unchanged earlier runtime/driver evidence is reused only where its bytes match exactly.

The exact tested VSIX is:

`/home/subho/work/dev/insors/insrc/.insrc/tmp/empty-list-qualification-1ff6ce85/current-final.vsix`

SHA256: `aa9ce4f78d744d08a5abf04d60e9e3a7916d44ac3f418ed99483d3a9f29e5ac2`

Install this qualified archive after human approval. Rebuilding after metadata commits can change generated installer metadata; another archive must receive its own verification. Installed bytes have **not** yet been checked because this build has not been installed.

## Limits and next gate

Qualification covers Linux VS Code 1.148.0 and supported floor 1.141.0 on owned private displays. Native Chromium composition coverage does not qualify an OS IME engine or other platforms. Rollback coverage swaps the renderer against current workers/native host; it is not a full installer downgrade. Only acknowledged durable prefixes are recovered. Unknown/incompatible/corrupt records remain retained.

The ISSUE-anchored tracker chain cannot ensure a Story issue without a Define; the existing tracker attachment limitation is retained in workflow records. Local approved artifacts and all task/build gates remain authoritative. No Define or tracker link was fabricated.

The registered `insrc_present` tool has declared `BUILD-1ff6ce85c7138330-s1` successfully, and the explicit artifact-specific human approval/install request has been delivered. Finish Task 7 registered revalidation and await the human decision. Preserve existing pending edits/recovery copies before any authorized reload. After approval and installation authorization, install the exact archive and verify the installed browser/worker bytes before reporting installation complete.

## Final-gate sequencing clarification

The first final verdict confirmed implementation and source-bound evidence, but requested a retained handoff smoke execution and BUILD presentation before the final verdict. The registered `insrc_present` call returned this BUILD as `presented`, with no `notPending` names. That earlier presentation call did not grant approval. The explicit artifact-specific human approval/install request has now been delivered through `functions.request_user_input_async`, which returned accepted=true. The decision remains pending; no approval or installation is claimed. See `build-evidence/t7/human-handoff-request.json`. A substantive replayable handoff smoke verifies all407 source inputs, package and handoff/evidence hashes, genuine successful coordinator results, approved plan/task-manifest alignment and the presentation receipt. Registered validation can execute that mapped case directly.

All seven planned tasks exist in the approved plan and task manifest; t1–t6 have registered passes. Task7 is the current validation and its pass is recorded by the registered gate only after its verdict. This postcondition cannot be manufactured beforehand. The explicit human approval handoff has now occurred. The controller will re-present the resulting latest BUILD after the verdict and honor only the user’s explicit artifact-specific decision before calling the registered approval tool or installing anything.
