<!-- insrc:artifact ISSUE-280949758aca24f5 -->

# Keep scratchpad text editable in narrow split panes

## Reproduction

During S004 Task10 native qualification on VS Code1.148.0, complete the existing multi-pane clean-delete case, then open a title-only scratchpad in the fourth editor column and try to click/type in its heading. At a222px webview viewport the real H1 has width0px and height254px; the actual renderer has initialized and the native source remains clean '# Dirty\n'. Trusted pointer editing cannot proceed. Reproduced in coordinator72a8b348-ff5f-493f-b73a-801639f850f6 and confirmed with geometry in5207a10f-b451-46ce-beed-14672518b6db. Evidence: docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/narrow-pane/insrc-scratch-host-svRLDe/authoring.json. Expected: headings/body remain readable and directly editable in a narrow normal VS Code split, while wider layout is retained. Story#432 Task#443 remains open and failed pending correction.

## Root cause

The configured renderer imports Crepe's common theme and the existing project stylesheet. The installed theme's .milkdown .ProseMirror reset uses padding60px120px; vscode-plugin/src/panels/scratch-editor.css does not constrain that padding for narrow viewports. Native geometry shows the renderer consumes240px horizontal padding in a222px viewport, reducing its H1 content box to zero width. This is a layout failure; the document/source verifier has not rejected an edit. Graph grounding confirms the existing CSS import and reusable browser/native seams, but graph closure is incomplete (8excluded/13unstored relationships); direct source reads and actual native geometry establish this diagnosis.

## Fix intent

Keep source text readable and pointer editable in supported narrow split panes through a localized responsive renderer styling correction, preserving the single Markdown pane and normal wider presentation. Add focused narrow/wide browser and real-native geometry/input regressions, retain all failed attempts, and requalify affected S004 CSS/runtime/package/native evidence before Task10 can pass. Preserve source/proof/history/Find, storage/IPC/provider contracts and all unchanged Task11 performance thresholds; do not widen the test window or waive the failing authoring case.

## Citations

- **[[c1]]** `code` `vscode-plugin/src/panels/scratch-editor-webview.ts` — "Configured renderer imports the existing editor stylesheet."
- **[[c2]]** `code` `vscode-plugin/src/panels/scratch-editor.css` — "No responsive override of Crepe ProseMirror fixed horizontal padding."
- **[[c3]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/narrow-pane/insrc-scratch-host-svRLDe/authoring.json` — "viewport width222; ProseMirror padding60px120px; H1 width0."
- **[[c4]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/README.md` — "Native authoring group failed; grouped Find passed on both hosts. Task11 not started."
