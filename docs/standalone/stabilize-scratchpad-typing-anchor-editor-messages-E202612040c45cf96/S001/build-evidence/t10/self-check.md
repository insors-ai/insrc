# Task 10 — browser and contract qualification

The production deferred path is active. No new feature, dependency, package, installation or user-profile change was added in this task.

## Critical self-review

Reviewed the observer filter/apply boundary, configured compiler lifecycle, independent validation and apply acknowledgement, explicit action sequence barriers, native opening-journal reservations and durable IO after detach, renderer receipts/deadlines, recovery-only reconstruction, dated mapping and Find invalidation. Existing exact source, intent and native proof checks remain mandatory.

Found and fixed duplicate apply-ack rollover: the renderer unconditionally opened another epoch for a replayed acknowledgement even after state had ignored it. This could overwrite an opening epoch's waiter and conflict with the native stream. Rollover now requires a transition from pending to clean. The real production pane/controller/store test replays the exact acknowledgement while the next configured-worker base response is held, asserts no extra journal-open, then accepts trusted input and explicitly saves that exact next sequence. Both ordinary idle and explicit action paths pass.

No additional established critical defect was found in the reviewed paths. This is a manual self-check, not an automated code-review verdict.

## Observed results

- Complete 101-file scratchpad selection: run d06b85fd-6c02-443a-8c5a-1989adbd0460, 308 passing cases, four failures, 23 opt-in native skips. 97 file processes returned success; this is **not** an all-green sweep or native qualification. Cleanup confirmed all actors closed. Full results and logs are retained.
- The four failed historical provenance audits are dated creation, dated guard, dated rollback and Find final audit. All bind historical qualification to current product hashes. `pre-story-provenance.json` proves that each already mismatches the unchanged pre-story commit a65e85be2796c25cc07c5c513d87c504e425fab3 (9/7/9/18 source mismatches). Their assertions and historical evidence are unchanged. They are not current native proof. Task 11 must supply new current-source qualification.
- Final post-fix run 5887993c-8e78-4565-8dcf-a977125c9666: all five files passed (production idle, trusted typing panel, mapped consumers, durable journal recovery, native adapter). No case skipped or missing; confirmed actor closure.
- Host and webview production TypeScript configurations pass with no emit. Diff whitespace check passes.
- Trusted browser matrix includes prose/actual CodeMirror caret and composition input, light/dark/high-contrast token palettes, blur/lock, 280/320/900px at 100/200% zoom; fixed 48px message rail, long-error keyboard scrolling, unchanged document/selection/scroll geometry and Find reveal/paint clipping. Runtime measurements and nine screenshots retained in `browser/`; narrow 280px at 200% and dark screenshots visually inspected. Screenshots are browser fixtures, not the installed VS Code plugin.
- Production idle fixture uses real native controller, configured host worker and private fsynced recovery store. Its observed zero main-thread serializer/parser/hash work during trusted prose/code/table edits, full >=2000ms silence before ordinary compile, and exact Save acknowledgement are recorded in production-runtime.json. The test's compiler audit wrapper is instrumentation; do not describe it as byte-identical packaged worker proof. The separate configured-worker regression covers packaged workers.

## Exact named mappings

- ScratchTypingRegression: production pane two-second silence case; full two-second silence/composition scheduler case; actual configured-worker rich-edit case.
- ScratchTypingCaret: trusted prose/code/IME caret case in scratch-typing-panel.test.ts.
- ScratchBottomMessageRail: both footer geometry/recovery and inner Find/reveal cases in scratch-typing-panel.test.ts.
- ScratchMappedTypingPresentation: current mapped widgets Find/copy/explicit Send case.
- ScratchJournalRecovery: durable changed frames before receipt/after release; native explicit reopened journal copy; fresh configured-worker LF/CRLF/dated-prefix recovery.

No current native 1MiB paint-latency, OS IME, installed-extension lifecycle or crash/restart qualification is claimed here. Those remain task 11. No historical failed audit or skipped opt-in test is represented as passing.
