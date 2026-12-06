# BUILD handoff — recovery UX correction

Story `1ff6ce85c7138330/s1`, Task7, within the still-open BUILD. LLD revision2 and PLAN revision2 remain approved. The user requested fixing the failure-state UX before approval/installing the empty-list fix.

## Result

Existing text-editor, Markdown-copy and plain-text-copy actions now live in the fixed48px bottom message rail as monochrome theme-aware icons. Search, lock and new-entry controls retain the normal single-row top layout. Recovery actions remain reachable while long diagnostics scroll.

A separate pending-edit notice survives later status messages. Repeated failures retain an already reconstructed copy. Exact late native acknowledgement removes obsolete recovery actions and enables safe fallback. Unconfirmed lock failures expose actionable recovery while their pending edits continue blocking text-editor switching. Startup refusal without pending edits offers only the text-editor fallback.

This uses the existing handlers and recovery flow. Codec3, the same-schema codec2 compatibility identity, stored journals, source guards, copy-only purpose and independent native source authority remain unchanged. The empty-list fix is included in the replacement package.

## UX evidence

[Layout preview](UX-recovery/preview.html) links light, dark and high-contrast actual DOM/CSS captures and screenshots, saved beside the LLD. Controls are inert in the static preview. These document the implemented correction without changing lifecycle-managed design content or hand-authoring managed companion references. The existing approved recovery interaction and sequence remain applicable; no storage relationship or public IPC changed.

The actual error state was checked at280/320/900px and100/200% zoom. Checks include exact theme foreground colors, transparent icon backgrounds, normal-toolbar row geometry, fixed48px rail, real keyboard diagnostic scrolling, trusted recovery click/busy state, configured-worker copy, status replacement, repeated failure, late acknowledgement, unconfirmed lock and clean startup refusal. Light and dark screenshots were visually inspected. Native normal-state UI/caret/footer/actions were separately requalified.

## Fresh qualification

| Run | Result |
| --- | --- |
| Offline58e6fb5a-1fe4-46fc-b24a-d52af14fcd53 |414/414 tests in95files; zero failures/skips. |
| Current5639dbe5-1f50-4eb3-9924-fdebc49ecae0 |12/12 tests in8files, including current/floor empty-list and coupled codec2/3 journal rollback cases. |
| Minimumdc1acae7-521b-4ff4-8376-b0c02c42ac51 |5/5 tests in3files. Both complete cohorts cover all15 lifecycle roles. |
| Audits62d0a53f-7217-4041-8ad2-d0fb55a20ab6 |4/4 unchanged provenance audits. |
| Typing7077949f-e755-448a-988e-902ac4efeafc |3/3 native rich/dense/UI roles; original1MiB corpora,20trusted edits each and40retained CPU profiles. |

All listed runs confirm owned-actor closure. They use private displays and isolated profiles. No failed, interrupted or superseded result is counted as current qualification. No source/runtime/driver hash, rendering bound or version exemption was introduced.

Rich/dense median render is106.05/75.20ms against the unchanged150ms limit. Profiled processing p95 is1752.6/1128.8ms, measured separately after actual2000ms silence. These do not establish a universal1.4s processing maximum. The separate current/minimum original performance gates also pass their own bounds; their raw samples and summaries remain in Task5 evidence.

## Critical self-review

- Exact HTML marker admission, protected raw spans, narrow valid-boolean spacing projection, meaningful attributes/text/marks/type identity and codec revisioning remain intact and pass the fresh regression/real-input cases.
- Recovery still requires explicit copy operations, configured replay, exact sequence/checkpoint/chunk/checksum bounds and a recovery-only compiler purpose. Current/floor mixed-renderer cases retain exact original codec2/3 source and journal bytes through every phase and host shutdown, then produce exact explicit copies after restore.
- All callers that expose text-editor fallback were inspected: terminal failure, unconfirmed lock and retained-draft notification. Pending edits keep switching blocked while recovery stays available. Receipt alone does not enable switching; the valid-late-application case is independently tested.
- Message replacement cannot clear the separate retention notice. A repeated failure cannot clear an existing reconstructed copy. Busy worker ownership and stale-copy refusal remain unchanged. No automatic apply/rebase/discard/Send was added.
- The footer keeps its fixed allocation and inner diagnostic scrolling; normal document/selection geometry, Find reveal, native caret/IME, history, Send, lock and close checks pass. Normal typing does not add full-document scans/serialization; original2000ms scheduling and explicit action barriers remain.
- The exact new archive, browser assets, shipped CJS host worker, separate native raw worker, dependency closure and vendor provenance are verified. All407inputs were freshly frozen, including the vendor manifest; independently pinned before/after bundle receipts additionally match. No legacy missing-input fallback remains.
- Root registered typecheck is run by the final gate; explicit extension `tsc --noEmit` passes. The final handoff smoke verifies source/package/evidence bytes, genuine coordinator results, approved plan/task accounting and registered presentation.

No further blocking implementation gap was found after covering the unconfirmed-lock edge. Previous failures, interrupted/stopped runs, source freezes, original40profiles and the previously reviewed archive are preserved in `build-evidence/ux-correction/history`, Task5 history/raw runs, and the work-root archive history. The intentionally stopped run was cancelled through its exact owned coordinator and confirmed cleanup before source modification. The external termination was recovered only after verifying retained actors/process groups and owned browser profiles had ended.

## Source and package identity

[Final source manifest](build-evidence/t7/final-source-manifest.json) binds all407freshly frozen source/tool inputs, with no uncovered panel files. Frozen commit: `bb0ab8008`. [Task5 qualification](build-evidence/t5/qualification.json) and [Task6 qualification](build-evidence/t6/qualification.json) retain the actual results for this Task7 correction. Historical Task5/6 registered verdicts apply to their earlier source revisions; this Task7 final validation certifies the fresh corrected-source evidence. They are not relabeled as fresh verdicts.

Exact replacement VSIX:

`/home/subho/work/dev/insors/insrc/.insrc/tmp/empty-list-qualification-1ff6ce85/current-final.vsix`

SHA256: `ef4d7de81ffba53919e182acba414d51af9c8b154eb2f713184bd2c37b1513ba`

The old `aa9ce4…` archive is retained under work-root history and is superseded for this correction. Install the exact replacement after explicit human approval and a passing final registered gate. A rebuild can change generated installer metadata and requires another archive identity check. Installed bytes have not yet been checked because installation has not started.

## Approval and limits

All seven approved task IDs are reconciled. Previous task passes are preserved, and this registered Task7 gate writes its own new result only after judging; no pass is fabricated as its own prerequisite. The registered `insrc_present` call returned this BUILD as presented with zero notPending names. The explicit updated artifact-specific approval/install request was delivered through `functions.request_user_input_async` (accepted=true) before final revalidation; its actual delivery receipt is recorded in `build-evidence/t7/human-handoff-request.json`. The decision remains pending until the user replies. The latest BUILD will be presented again after the verdict. Only the registered approval tool may record the explicit human approval; installation follows the final pass and authorization.

Linux VS Code1.148.0 and supported floor1.141.0 are covered. Native Chromium composition is not an OS IME-engine or other-platform qualification. Rollback swaps the renderer with current workers/native host; it is not a full installer downgrade. Only acknowledged durable prefixes are reconstructed; unknown/corrupt/incompatible records remain retained. A fresh browser rendering of the unchanged approved sequence companion remains unavailable because the browser access host is unavailable; its source/table was inspected and actual runtime UI screenshots were verified.

Preserve existing pending edits/recovery copies before any authorized reload. Installation must verify the exact installed archive/browser/worker bytes. The known ISSUE-anchored tracker limitation (missing Define for ensuring a Story issue) remains documented; no tracker linkage or Define was fabricated.
