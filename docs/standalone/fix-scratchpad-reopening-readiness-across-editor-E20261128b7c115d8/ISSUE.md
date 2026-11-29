<!-- insrc:artifact ISSUE-b7c115d891582ab8 -->

# Fix scratchpad reopening readiness across editor groups

## Reproduction

1. Open a scratchpad in its Markdown editor, initially locked. Select text and click Send to open chat in another editor group.
2. Reveal the note, unlock it, and open a sibling scratchpad using the remembered editable preference.
3. Reopen the original note through the normal scratchpad open command.
Observed on VS Code 1.141.0 and 1.146.0: opening rejects after 15 seconds with 'Scratchpad editor did not initialize; the file is retained.' The snapshots include successful initialization messages for both notes, an original pane active in column 2, and tabs for the original URI in columns 1 and 2. A same-source floor retry passed, so preserve this as an intermittent failure, not a fixed problem. Expected: await the correct live initialized editor selected by VS Code without losing source, changing locks, or opening an arbitrary pane.
This blocks linked-scratchpads-vs-code epic 2846f076fd5f785f, S001 task t24 / insors-ai/insrc#372. The later full-bound t15 and final BUILD approval remain incomplete. Failure evidence: /tmp/.insrc/scratchpad-t24-floor-authoring-probe-initial-failure.json and /tmp/.insrc/scratchpad-t24-current-authoring.json. No independent host proof had started at the timeout, so the failure precedes concurrent Markdown validation. A further diagnostic run passed reopening but failed guarded browse deletion; preserve that separate failure rather than claiming authoring is qualified.

## Root cause

Confirmed code boundary: openDocument snapshots TabGroups immediately after vscode.openWith, selects a group, then passes a fixed column to awaitEditor. awaitEditor polls the per-document pane map for a non-disposed pane in that column and requires its initialized flag; it does not re-resolve the selected group during that wait. The failure is at this readiness/placement boundary despite previously initialized live editor evidence. The precise event sequence producing the mismatch is not yet diagnosed; do not assume that merely raising the deadline, accepting any initialized pane, or retrying fixes it. The approved fix must begin by capturing the chosen column, pane/session initialization and document disposal at the failing wait, then establish the causal mismatch before changing production behavior.

## Fix intent

Diagnose and correct the existing editor-selection/readiness contract so reopening follows VS Code's actual group placement and succeeds only for the correct live document/pane session. Keep current lock preferences, exact document identity, multi-pane/cross-window behavior, initialization failure, cancellation, disposal, bounded timeout and text-editor fallback. Do not bypass proof checks, force-save/unlink documents, change the user's pane UX, or increase timeouts to hide the failure. Add deterministic pane/group lifecycle regression coverage and repeat required floor/current native authoring and lifecycle checks. Preserve all failed runs, including the separate diagnostic deletion failure; investigate or track that failure independently if it has a distinct cause. Resume S001 t24 and original t15 only through their existing gates; retain 1 MiB note, 2 MiB bridge, 150 ms median render and 1 s p95 canonical acknowledgement requirements. This is a bounded existing-contract repair; re-triage if diagnosis requires a wider architectural change.

## Citations

- **[[c1]]** `code` `vscode-plugin/src/panels/scratch-editor-native.ts:409-457`
- **[[c2]]** `code` `vscode-plugin/src/panels/scratch-panels.ts:106-109`
- **[[c3]]** `code` `vscode-plugin/src/panels/__tests__/fixtures/scratch-editor-authoring-host.ts`
- **[[c4]]** `doc` `/tmp/.insrc/scratchpad-t24-floor-authoring-probe-initial-failure.json`
- **[[c5]]** `doc` `/tmp/.insrc/scratchpad-t24-current-authoring.json`
- **[[c6]]** `prior-artifact` `TASK-2846f076fd5f785f-s1-t24`
- **[[c7]]** `doc` `/tmp/.insrc/scratchpad-t24-current-authoring-readiness-diagnostic.json`
