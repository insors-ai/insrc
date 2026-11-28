<!-- insrc:artifact ISSUE-4e3945fea220a452 -->
**Tracker:** [insors-ai/insrc#382](https://github.com/insors-ai/insrc/issues/382)

# Make the docs-review "Presented for review (N):" strip a collapsible panel, collapsed by default

## What was asked

User request: in the VS Code docs-review panel (the custom editor panel for presented documents), the "Presented for review (N):" strip at the top of the document view always stays expanded, showing one button per chat-presented document even when the user just wants to read. Make it a collapsible panel that is collapsed by default.

## Why

The strip was rendered as a plain always-visible span (#insrc-rv-presented) filled by rvPresented() with the count label plus one open-doc button per presented document, with no disclosure mechanism — unlike the saved-comments #insrc-rv-hist strip which already uses a native details/summary disclosure.

## Change

Render #insrc-rv-presented as a native <details>/<summary> disclosure: the <summary> carries the existing "Presented for review (N):" count label, the disclosure body holds the unchanged per-document open-doc buttons, no open attribute is ever emitted, and rvPresented() removes the open attribute on every rebuild so a reload/hide always resets to collapsed. The list.length<2 visibility guard and the docs-content presented payload contract are unchanged. If keyboard focus was inside the disclosure when it closes on rebuild, focus moves to the summary. Implemented and build-approved (BUILD-e48813af5ed4f9e0-s1 rev 5, commit 57d6c43a6): gate tests 5 pass / 0 fail, root and plugin tsc clean.
