# S004 Task10 native qualification — current refresh pending

Historical initial qualification: Both planned live groups were exercised on the frozen current product on VS Code 1.141.0 and 1.148.0. The authoring/lifecycle group is **failed**: current-host authoring reproduces a real narrow-pane layout defect. The grouped Find/accessibility group passed on both hosts. Task11 has not started. No performance or whole-story acceptance is claimed.

Current positive observations and exact provenance are in responsive-refresh/manifest.json and T10-FREEZE-r10.json; registered resubmission is pending. All earlier failures below remain historical.

## Product and test identity

`T10-FREEZE-r9.json` contains the current 43-file product hashes, runtime assets, raw native host worker, five tool binaries and 69 fixture/corpus files. All hashes matched at collection; canonical product files matched the isolated worktree. Release runtime remains Task9 revision3, including its separately hashed raw-native and release-worker wrappers. Revisions1–9 retain pre-cohort qualification identities; changes between them affect test observations/targets only, not product code. The canonical unrelated package-manifest change is mirrored for qualification and remains excluded from this Story commit.

## Results

- Four actual empty/title-only/legacy/existing-day creation cases passed on both hosts: trusted pointer/Enter/Space, held real ack and repeated busy click, real immediate typing, independent native proof, separate typing/creation Undo/Redo, original date retention and no implicit Save/Send.
- Grouped native Find passed locked/editable on both hosts: Enter/Space/Tab controls, complete dated counts/labels, only-target-day expansion, exact formatted prose and tail-caption bounds, real lazy CodeMirror mounting/folding/unfolding, input focus and caret preservation, source-cancelled reveal authority, unchanged native source/version and no implicit actions. Both committed screenshots were visually inspected; this verifies the illustrated regular-width layout only.
- Native guard and compatibility checks passed on both hosts: original stamp/body edits, rich whole-entry deletion, last-entry/empty-day cleanup, whole-document deletion and exact native Undo/Redo, all through the independent verifier.
- Existing native Save/autosave/Undo/Redo, wrong-target and pending-action checks passed on both hosts. All15 restart/recovery runs passed on each host, including six blocked-worker/apply boundaries and exact crash ownership/disposal.
- Trusted shortcut/composition/pointer Find edges passed on both hosts.
- Floor saved-daemon authoring passed, including saved-only search/refresh, recovery failures, click-only Send, real clipboard/drop/pickers, link-field native history, clean/dirty/pending delete and native Find. Current authoring passed through clean multi-pane deletion, then failed at pointer editing in its fourth narrow editor group; later authoring checks remain unqualified there.

## Reproduced blocking defect

`narrow-pane/insrc-scratch-host-svRLDe/authoring.json` records native geometry on VS Code1.148.0: pane viewport222px; actual ProseMirror padding60px120px; H1 text `Dirty` has width0px and height254px. The installed Crepe theme defines fixed horizontal padding; the product has no responsive override. Source remains `# Dirty\n`, clean, and the actual renderer initialization completed. Earlier current attempt has the same terminal native click failure. This is a real layout issue, not an acceptable passing timeout, and has not been fixed by increasing the test window or weakening selectors.

## Failed attempts retained

`runs/` keeps all eleven coordinator results, TAP logs, process journals and cleanup receipts. `native-reports/` retains complete saved-daemon role reports including failures. Initial grouped Find runs failed a caret assertion; removing a redundant asynchronous Ctrl+A and comparing the actual trusted-input range yielded the passing unchanged product. Old feasibility/guard probes needed actual DOM selection synchronization and a semantic Undated control selector after widget introduction. Authoring pointer targets now name real text blocks; menu deletion uses stable row identity instead of the mutable title/filename. Oversized paste explicitly asserts trusted1048577-character clipboard delivery and unchanged source/recovery. One guard wrapper failed only because its evidence output path was mistyped; that failed run remains and the corrected wrapper passed. These corrections never replace or relabel prior failures.

Every completed coordinator reported confirmed cleanup; per-role native launch/disposal evidence is retained. Node22 typecheck passed for the added fixtures; no automated design/code review endpoint was used. All11tasks/22groups remain in the approved plan; Task10 and whole BUILD remain incomplete, and human approval gates remain.

## Follow-up after registered gate1

Gate1 failed the real native authoring requirement and identified a qualification-code defect: the failure diagnostic used action mode, which can bring a page to the foreground. This has been corrected to acquire an observe identity and read only with its `contextFence`; no diagnostic focus change is requested. Product/runtime hashes remain unchanged.

The subsequent actual current-authoring run `d6ea22f4-902b-4ce2-a94b-6db5cc07b2b1` passed all ordinary authoring cases. This is retained as a real positive run, and means the earlier failure depends on actual split geometry; it does not repair or invalidate the measured222px zero-width defect. A normal VS Code equal-editor-width command was added before the dirty-edit case to make the narrow variant explicit. The following run `224ef174-0a92-46dd-aa54-6b7e33c30eed` failed earlier at editor initialization and **never reached that new command**. Its context-fenced failure observation completed (`observation-only-failure/authoring.json`), reporting a313px viewport. No equal-width execution or additional initialization root cause is claimed from that attempt, and no further unchanged retry was started.

Both new attempts, their immutable reports and cleanup receipts are retained. The current positive ordinary case does not turn the unresolved narrow variant or the latest interrupted qualification into a whole Task10 pass. The proposed responsive correction is pending approval as ISSUE-280949758aca24f5. Task11 and final BUILD remain unqualified.


## Approved responsive correction and complete native refresh

BUILD-280949758aca24f5-s1 is approved/completed with an override limited to standalone native-test accounting. This parent planned Task retains ordinary reported-live mapping and receives no performance or behavior waiver. Current evidence is responsive-refresh/manifest.json: approved-fix frozen-basis native creation/grouped Find/authoring and newly refreshed final-runtime source guards, native actions, all15 lifecycle roles per host and Find edges. Every actual runtime asset matches Task9 revision4. Precise filenames distinguish native-actions from the separate narrow-pane responsive regression. Prior failed Task10 verdicts and attempts remain historical; the current two native groups are passing observations awaiting registered resubmission. Task11 is unstarted.
