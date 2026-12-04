# S004 Task10 cohesive fix and qualification

The directional dependency correction, public focus ownership integration, and per-pane code readonly propagation are implemented together. This is open Task10 work under HLD12/LLD6/PLAN7 and issue #443. Original task IDs, 22 named groups and 23 subjects remain unchanged. Registered Task10 validation is still pending.

## Changes

- Keep the immutable `@milkdown/components` 7.23.0-insrc.1 artifact, authenticated input, exact TypeScript/published ESM directional bridge delta, root dependency override and fail-closed bundle/consumer verification. No wider vendor patch.
- Register one typed public code-view controller before initialization readiness. Preserve the original selected Ref, original rendering, optional callbacks and receivers. Restrict background selection handoff and the narrow owned-inner mutation/foreground retarget policies to current source/root/view owners. Explicit native-command focus is checked against current version, draft sequence, pending/conflict/deletion/disposal and lock-transition state before transfer and acknowledgement. No generic focusin/pointer/Tab/Escape repair.
- Synchronize effective CM readonly state through per-Crepe public plugins/Compartment. Initialize lazy/new states from the current outer mode, visit mounted views only on real mode transitions, coalesce reentrant updates at the microtask boundary, and revoke queued work on teardown. Source, selection and native history remain authoritative elsewhere.
- Make real input tests hit-test visible text geometry and require actual target focus/editability before input. Preserve covered/unfocused failures. Fix stale source checkpoints, accidental language-popup clicks, composition-end trust attribution and an incorrect assumption that Unlock leaves the Find textbox focused. Library-contract history is labelled separately from real TextDocument history.
- Keep instrumentation in fixture builds. Direct callback fixtures suppress only automatic registration and install their own inspected controller. Production has no adapter-disable switch or fixture globals. Real VSIX tests scan emitted runtime JS and verify dependency receipt/license inclusion; Git-free rollback uses an independent dependency installation.

## Evidence

`final-runtime-binding.json` independently binds **44 production native actor results** to every browser asset from the actual VSIX. Versions: floor1.141.0/current1.148.0. Each host passed code lock/relock/unlock, reverse selection, trusted code composition, exact native Undo/Redo/Save and canonical-source updates while Search owns focus; full authoring/explicit Send/paste/drop/picker/field behavior; all15 lifecycle roles; dated creation/guards/grouped caption/lazy-folded Find; responsive splits; and12 native Search cases (six rapid, six settled) with continuous focus retention of at least500ms. Rapid cases have no300ms settling precondition. All actor disposal is confirmed.

`production-package.json` records the real VSIX, bundled dependency closure, archive-byte checks, fixture exclusion, local assets/CSP, independent packaged host-worker admission and candidate ticket negative controls. `production-rollback.json` covers current/rollback/old-codec refusal/restoration from a Git-free snapshot. `production-native-fallback.json` covers real old-client same-file text fallback, complete source/recovery bytes and fresh current restore. `production-freeze.json` records exact product/fixture/tool hashes and packaged browser bytes. Native fixture host-worker bytes are separately identified from the shipped CJS wrapper.

Passing owned runs:

| Run | Scope |
| --- | --- |
| 7b7c43e9-6e8b-480f-b33c-4dc3e02116c5 | Complete candidate core/native cause, transitions, mode/policy/input and authoring/lifecycle |
| aa5de7cb-7c98-4034-b5c4-a4b96815ce61 | Candidate native code history/dates/guards/responsive passed; authoring input precondition failed and retained |
| de5c8379-a81f-4e20-ac39-ad6492b62ebc | Integrated dated safety/package/rollback passed; manual registration/control prerequisites corrected separately |
| 4426c741-115a-461c-8266-0f688ed7fccf | Three-way public contract, transitions, negatives, actual final package and Git-free rollback passed |
| 1cf6ab4e-090c-4493-80bb-3e86a1c04182 | Host NodeNext and browser Bundler TypeScript checks passed |
| 73e933b5-6bc9-4e1e-9910-6cadd897d391 | Current production native cohort; post-Unlock query assumption failed, every other file passed |
| 99201847-e3cc-45ce-b19a-a60660f2d874 | Corrected current production authoring/Find and12 Search edges, artifact13, recovery/Find/Markdown regressions passed |
| bda79202-bafe-44c1-ae89-0a36b5f53486 | Full floor production cohort and production Find/native adapter/independent host admission passed |

Raw run logs, counts, close journals and cleanup are retained under `runs/`; candidate attempts remain in the original attempt folders. A duplicate candidate launch was rejected before admission; exact original freeze bytes were recovered and verified against the recorded receipt (`receipt-consistency.json`). This is a metadata repair, not an accepted concurrent run or an unrecorded retry.

## Scope and limits

The sixteen-area ledger is `coverage.json`. Malformed-owner/default/receiver cases are direct public contract tests on real exported instances. Source-reviewed excluded root/composition branches are distinguished from trusted native input and peer/window proofs. No claim of OS IME-engine qualification is made for Chromium protocol composition; raw event trust flags are retained. The production package and every required native actor use identical browser bytes; native fixture host bundles differ by role and are independently hashed.

S00124 completed tasks retain source/proof/history/recovery/lock/Save/explicit click-only Send authority. S00216 completed tasks retain saved-only indexing/search, title128 and physical3-line previews/caps/ranking/deletion. S003 remains completed by override with ordinary1991.5ms/resumed1829.6ms exceeding1500ms, and current timing withheld. This correctness work does not waive or reclassify those failures. Forward Task8/9 qualification is recorded here; historical outcomes and Task5 ordering exception remain. Task11 performance is a later gate. No new issue or task was invented for gaps fixed within this open build.

## Registered-checkout transfer

Canonical clean install87bfc824, current package/contractsbe7b0d06 and strict host/browser/manifest5a15908e passed. All implementation and fixture source bytes match the isolated qualification; the only manifest difference is a pre-existing unrelated Vibe setting, retained unstaged. Actual canonical VSIX browser and shipped/native worker bytes match the fully qualified runtime. `canonical-runtime-binding.json` records this correspondence. Task9 top-level certificate/package/rollback/fallback records are forward-refreshed; previous exact certificate and manifest inputs are retained under `t9/history/before-public-focus-integration/`.

The original native dated inverse and creation drivers also passed again on current production (run4c72cfb6). Forward Task8 evidence is `t8/forward-focus-integration.json`; Task4/5 current-source audit certificates now bind fresh native results and retain their prior files under `history/before-public-focus-integration/`. No historical task outcome or ordering record was rewritten.

Certificate-audit attemptc31eaa25 correctly rejected a basic seams result accidentally selected for the extended Task4 guard certificate (`lastEntryDayUndoRedo` absent). The Task4 certificate now references the full extended guard actor from the already-passing production cohort73e933b5; Task5 references its fresh creation actor4c72cfb6. Both reports and all audit failure logs remain. This was selection of the wrong retained evidence record; no source/assertion/driver was weakened.

All three forward current-source evidence audits passed in canonical runb67bec45 (zero failed/skipped cases); logs/counts/close journals and confirmed cleanup are retained. Registered Task10 validation follows the scoped implementation commit.

## Registered validation outcome

Implementation commit **5f8e52d48**. The registered `insrc_build_step validate s4/t10` call persisted `testsPassed:true` for that commit, both named groups and all four mapped files (six actual test cases) passed. The MCP caller timed out after300s. The independently owned judge session01a23aa2 reached the separate hard300s deadline with **no usable final verdict**. The previous BUILD failure remains; it is not a new failed semantic verdict, and no pass has been copied into the ledger. Task10 remains open and Task11 unadmitted.

This is the already-approved, previously deferred framework defect **ISSUE-ccf85890d1e5dd27**, `docs/standalone/make-build-validation-outcomes-retrievable-across-E20261130ccf85890/ISSUE.md`. No duplicate issue or validation was started. `registered-validation-timeout.json` retains the request identity, actual persisted case results, timestamps, source deadline and observed absence of a verdict. The unfinished judge's observations are not a completed pass/fail; verification limits remain explicit in the coverage ledger.

Correction to the progress report: background metadata `git_config` activity after the judge exited was initially mistaken for continued validation finalization. Inspection of the owned judge session and fixed deadline confirms no final verdict was produced. That background activity does not authorize waiting for or asserting a late pass. User direction is required before resuming the deferred framework work; no override is inferred.

## User-requested validation retry,2026-12-04

The registered retry reused the stored mappings. The daemon recorded `testsPassed:true` at2026-12-04T06:56:14.348Z for commit298c6c0f6; all four mapped files passed. The MCP caller again timed out after300s. The actual judge session01a23fd6-e4e0-7dd3-98ae-e12d44f47789 had no terminal completion/final verdict, and its process exited. The BUILD Task10 result was not updated; Task10 remains open. `registered-validation-retry-2026-12-04.json` retains the exact observed state. No further retry, override or framework implementation was started.
