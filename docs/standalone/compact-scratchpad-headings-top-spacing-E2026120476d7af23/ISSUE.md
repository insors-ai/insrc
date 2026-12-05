<!-- insrc:artifact ISSUE-76d7af230371562a -->

# Compact scratchpad headings and top spacing

## What was asked

The scratchpad title and date font sizes are too large, with too much white space between the search toolbar and the note title. User requests a compact presentation after the completed toolbar change.

## Why

The scratchpad stylesheet overrides horizontal padding only, and loads after Crepe's theme styles. Direct inspection of the installed Crepe common/reset.css shows 60px vertical ProseMirror padding, a32px h1 top margin, and h1/h2/h3 sizes2.625em/2.25em/2em. At its16px base these are42/36/32px. The large defaults remain visible in the scratchpad.

## Change

Use scratchpad-scoped style overrides to render the note title at20px, day/date headings at16px, and entry/timestamp headings at14px; use consistent line height and weight, proportionally compact lower Markdown heading levels so hierarchy remains coherent. Reduce only the top editor padding to12px and remove the first top-level block's top margin; keep the existing16px horizontal gutter, bottom editing space, body text, code and list indentation. The title should begin about12px below the toolbar without a large blank band. Preserve search, theme colors, lock/dated controls, source Markdown, dates, persistence and shared-shell styling. Save an illustrative layout preview alongside this record. Verify real rendered heading sizes/top gap, wrapping and overflow, and rerun the existing toolbar/dated regression fixtures after implementation. This is a presentation-only follow-up to Story f28801d81e17803a/s1.

## Citations

- **[[c1]]** `stakeholder` `User feedback in this chat` — "the title & date font size in the pad is too big. also, there is too much white space between the search bar and the pad title."
- **[[c2]]** `code` `vscode-plugin/src/panels/scratch-editor.css:18` — ".scratch-pane .milkdown .ProseMirror { padding-inline: 16px; }"
- **[[c3]]** `code` `vscode-plugin/src/panels/scratch-editor-webview.ts:3-5` — "Crepe themes precede the scratchpad-local stylesheet."
- **[[c4]]** `prior-artifact` `docs/standalone/refine-scratchpad-toolbar-document-spacing-E20261204f28801d8/S001/BUILD.md`
- **[[c5]]** `convention` `vscode-plugin/node_modules/@milkdown/crepe/lib/theme/common/reset.css:44-45` — "padding: 60px 120px;"
