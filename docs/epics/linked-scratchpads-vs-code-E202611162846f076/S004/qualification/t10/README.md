# S004 Task10 native qualification — incomplete

Both planned live groups were exercised on the frozen current product on VS Code 1.141.0 and 1.148.0. The authoring/lifecycle group is **failed**: current-host authoring reproduces a real narrow-pane layout defect. The grouped Find/accessibility group passed on both hosts. Task11 has not started. No performance or whole-story acceptance is claimed.

## Product and test identity

`T10-FREEZE-r7.json` contains the current 43-file product hashes, runtime assets, raw native host worker, five tool binaries and 69 fixture/corpus files. All hashes matched at collection; canonical product files matched the isolated worktree. Release runtime remains Task9 revision3, including its separately hashed raw-native and release-worker wrappers. Revisions1–7 retain pre-cohort qualification identities; changes between them affect test observations/targets only, not product code. The canonical unrelated package-manifest change is mirrored for qualification and remains excluded from this Story commit.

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

`runs/` keeps all nine coordinator results, TAP logs, process journals and cleanup receipts. `native-reports/` retains complete saved-daemon role reports including failures. Initial grouped Find runs failed a caret assertion; removing a redundant asynchronous Ctrl+A and comparing the actual trusted-input range yielded the passing unchanged product. Old feasibility/guard probes needed actual DOM selection synchronization and a semantic Undated control selector after widget introduction. Authoring pointer targets now name real text blocks; menu deletion uses stable row identity instead of the mutable title/filename. Oversized paste explicitly asserts trusted1048577-character clipboard delivery and unchanged source/recovery. One guard wrapper failed only because its evidence output path was mistyped; that failed run remains and the corrected wrapper passed. These corrections never replace or relabel prior failures.

Every completed coordinator reported confirmed cleanup; per-role native launch/disposal evidence is retained. Node22 typecheck passed for the added fixtures; no automated design/code review endpoint was used. All11tasks/22groups remain in the approved plan; Task10 and whole BUILD remain incomplete, and human approval gates remain.
